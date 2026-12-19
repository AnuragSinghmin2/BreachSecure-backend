import PDFDocument from 'pdfkit';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';

const REPORT_DISCLOSURE =
  'Notice & Data Limitations: This report is compiled from BreachRadar catalog metadata and public breach intelligence sources. Source: Have I Been Pwned (https://haveibeenpwned.com, licensed under CC BY 4.0) and Source: XposedOrNot (https://xposedornot.com). Free public breach sources have limited coverage and are not conclusive proof that no exposure exists.';

const DATA_SOURCE_NAME =
  'Source: Have I Been Pwned (https://haveibeenpwned.com, CC BY 4.0) & Source: XposedOrNot (https://xposedornot.com)';

export function getWorkerStorageDir(): string {
  if (process.env.REPORTS_STORAGE_DIR) {
    return process.env.REPORTS_STORAGE_DIR;
  }
  let curr = process.cwd();
  for (let i = 0; i < 4; i++) {
    const pkgPath = path.join(curr, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
        if (pkg.workspaces) {
          return path.join(curr, 'uploads', 'reports');
        }
      } catch {}
    }
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return path.resolve(process.cwd(), 'uploads', 'reports');
}

export function maskEmail(email: string): string {
  const trimmed = (email || '').trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 1) return `***${trimmed.slice(atIndex)}`;

  const userPart = trimmed.slice(0, atIndex);
  const domainPart = trimmed.slice(atIndex);

  if (userPart.length <= 2) {
    return `${userPart[0]}***${domainPart}`;
  }
  return `${userPart[0]}***${userPart[userPart.length - 1]}${domainPart}`;
}

export function escapeCsvCell(val: any): string {
  if (val === null || val === undefined) return '""';
  let s = String(val).trim();
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

function decryptWorkerText(encryptedString: string): string {
  if (!encryptedString) return '';
  const parts = encryptedString.split(':');
  if (parts.length !== 3) return encryptedString;

  try {
    const [ivHex, authTagHex, ciphertextHex] = parts;
    const explicitKey = process.env.ENCRYPTION_KEY || 'breachradar-default-dev-secret';
    let key: Buffer;
    if (explicitKey.length >= 32 && /^[0-9a-fA-F]{64}$/.test(explicitKey)) {
      key = Buffer.from(explicitKey, 'hex');
    } else {
      key = crypto.scryptSync(explicitKey, 'breachradar-watchlist-encryption-salt', 32);
    }

    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertextHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return '[Encrypted]';
  }
}

export async function generateWorkerReport(ctx: {
  type: 'exposure_summary' | 'watchlist_status' | 'alert_history';
  format: 'pdf' | 'csv';
  userId: string;
  dateRange?: { from?: Date | null; to?: Date | null };
  db: mongoose.Connection;
}): Promise<{ buffer: Buffer; fileName: string; contentType: string }> {
  const userObjectId = new mongoose.Types.ObjectId(ctx.userId);

  // 1. Fetch user email
  const userDoc = await ctx.db.collection('users').findOne({ _id: userObjectId });
  const maskedUserEmail = userDoc?.email ? maskEmail(userDoc.email) : 'u***@breachradar.local';

  // 2. Fetch watchlist items (exclude demo data)
  const rawItems = await ctx.db
    .collection('watchlistitems')
    .find({ owner: userObjectId })
    .sort({ createdAt: -1 })
    .toArray();

  const watchlistItems = rawItems
    .map((item) => {
      let plaintext = item.value || '';
      if (item.valueEncrypted) {
        plaintext = decryptWorkerText(item.valueEncrypted);
      }
      return {
        ...item,
        decryptedValue: plaintext,
      };
    })
    .filter((item) => {
      const v = (item.decryptedValue || '').toLowerCase();
      return !v.includes('demo') && !v.startsWith('test-') && !v.endsWith('.test');
    });

  // 3. Fetch alerts (with date range if requested, exclude demo data)
  const alertQuery: any = { owner: userObjectId };
  if (ctx.dateRange?.from || ctx.dateRange?.to) {
    alertQuery.createdAt = {};
    if (ctx.dateRange.from) alertQuery.createdAt.$gte = new Date(ctx.dateRange.from);
    if (ctx.dateRange.to) alertQuery.createdAt.$lte = new Date(ctx.dateRange.to);
  }

  const rawAlerts = await ctx.db
    .collection('alerts')
    .find(alertQuery)
    .sort({ createdAt: -1 })
    .toArray();

  const alerts = rawAlerts.filter((a) => !a.breachDetails?.isFabricated);

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeBaseName = `breachradar_${ctx.type}_${timestamp}`;

  if (ctx.format === 'csv') {
    const csvContent = buildWorkerCsv({
      type: ctx.type,
      maskedUserEmail,
      watchlistItems,
      alerts,
    });
    return {
      buffer: Buffer.from(csvContent, 'utf-8'),
      fileName: `${safeBaseName}.csv`,
      contentType: 'text/csv; charset=utf-8',
    };
  } else {
    const pdfBuffer = await buildWorkerPdf({
      type: ctx.type,
      maskedUserEmail,
      watchlistItems,
      alerts,
    });
    return {
      buffer: pdfBuffer,
      fileName: `${safeBaseName}.pdf`,
      contentType: 'application/pdf',
    };
  }
}

function buildWorkerCsv(ctx: {
  type: string;
  maskedUserEmail: string;
  watchlistItems: any[];
  alerts: any[];
}): string {
  const lines: string[] = [];
  const generatedAt = new Date().toISOString();

  lines.push(escapeCsvCell('BreachRadar Security Exposure Report'));
  lines.push([escapeCsvCell('Report Type'), escapeCsvCell(ctx.type)].join(','));
  lines.push([escapeCsvCell('Account Target'), escapeCsvCell(ctx.maskedUserEmail)].join(','));
  lines.push([escapeCsvCell('Generated At (UTC)'), escapeCsvCell(generatedAt)].join(','));
  lines.push([escapeCsvCell('Data Source'), escapeCsvCell(DATA_SOURCE_NAME)].join(','));
  lines.push([escapeCsvCell('Notice & Limitations'), escapeCsvCell(REPORT_DISCLOSURE)].join(','));
  lines.push('');

  if (ctx.type === 'watchlist_status') {
    lines.push(
      [
        escapeCsvCell('Target (Masked)'),
        escapeCsvCell('Type'),
        escapeCsvCell('Status'),
        escapeCsvCell('Scan State'),
        escapeCsvCell('Breaches Count'),
        escapeCsvCell('Risk Level'),
        escapeCsvCell('Last Checked At'),
        escapeCsvCell('Added Date'),
        escapeCsvCell('Notes'),
      ].join(',')
    );

    if (ctx.watchlistItems.length === 0) {
      lines.push(escapeCsvCell('No watchlist items configured yet.'));
    } else {
      for (const item of ctx.watchlistItems) {
        const rawVal = item.decryptedValue || '';
        const maskedVal = item.type === 'email' ? maskEmail(rawVal) : rawVal;
        let scanStateText = item.scanState || 'never_scanned';
        let riskText = item.riskLevel || 'No Risk';

        if (item.scanState === 'never_scanned') {
          scanStateText = 'Not scanned yet';
          riskText = 'Not enough data';
        } else if (item.scanState === 'clean') {
          scanStateText = `Checked clean (${item.lastCheckedAt ? new Date(item.lastCheckedAt).toISOString() : 'scanned'})`;
        } else if (item.scanState === 'exposed') {
          scanStateText = `Exposed (${item.lastResultCount || 0} breaches)`;
        } else if (item.scanState === 'scan_failed') {
          scanStateText = `Scan failed: ${item.scanError || 'Provider unreachable'}`;
        } else if (item.scanState === 'not_supported') {
          scanStateText = 'Not supported with free data';
        }

        lines.push(
          [
            escapeCsvCell(maskedVal),
            escapeCsvCell(item.type),
            escapeCsvCell(item.status),
            escapeCsvCell(scanStateText),
            escapeCsvCell(item.lastResultCount || 0),
            escapeCsvCell(riskText),
            escapeCsvCell(item.lastCheckedAt ? new Date(item.lastCheckedAt).toISOString() : 'Never'),
            escapeCsvCell(new Date(item.createdAt).toISOString()),
            escapeCsvCell(item.notes || ''),
          ].join(',')
        );
      }
    }
  } else if (ctx.type === 'alert_history') {
    const baselineCount = ctx.alerts.filter((a) => a.isBaseline).length;
    const newAlertCount = ctx.alerts.length - baselineCount;

    lines.push([escapeCsvCell('Summary: Total Alerts'), escapeCsvCell(ctx.alerts.length)].join(','));
    lines.push([escapeCsvCell('Summary: New Alerts'), escapeCsvCell(newAlertCount)].join(','));
    lines.push([escapeCsvCell('Summary: Baseline Alerts'), escapeCsvCell(baselineCount)].join(','));
    lines.push('');

    lines.push(
      [
        escapeCsvCell('Alert ID'),
        escapeCsvCell('Date Detected'),
        escapeCsvCell('Breach Name'),
        escapeCsvCell('Classification'),
        escapeCsvCell('Severity'),
        escapeCsvCell('Compromised Data Classes'),
        escapeCsvCell('Status'),
      ].join(',')
    );

    if (ctx.alerts.length === 0) {
      lines.push(escapeCsvCell('No exposure alerts recorded in this time range.'));
    } else {
      for (const alt of ctx.alerts) {
        const classification = alt.isBaseline
          ? 'Baseline Exposure (Existing Breach)'
          : 'New Exposure Alert';
        const dataClassesStr = (alt.breachDetails?.dataClasses || []).join('; ');

        lines.push(
          [
            escapeCsvCell(alt._id.toString()),
            escapeCsvCell(new Date(alt.createdAt).toISOString()),
            escapeCsvCell(alt.breachName),
            escapeCsvCell(classification),
            escapeCsvCell(alt.severity),
            escapeCsvCell(dataClassesStr || 'Accounts'),
            escapeCsvCell(alt.status),
          ].join(',')
        );
      }
    }
  } else {
    // exposure_summary
    const scannedItems = ctx.watchlistItems.filter((i) => i.scanState !== 'never_scanned');
    const baselineCount = ctx.alerts.filter((a) => a.isBaseline).length;
    const newAlertCount = ctx.alerts.length - baselineCount;

    lines.push([escapeCsvCell('Metric'), escapeCsvCell('Value'), escapeCsvCell('Description')].join(','));
    lines.push([escapeCsvCell('Total Watched Items'), escapeCsvCell(ctx.watchlistItems.length), escapeCsvCell('Active targets')].join(','));
    lines.push([escapeCsvCell('Scanned Items'), escapeCsvCell(scannedItems.length), escapeCsvCell('Completed scans')].join(','));
    lines.push([escapeCsvCell('Unscanned Items'), escapeCsvCell(ctx.watchlistItems.length - scannedItems.length), escapeCsvCell('Pending first scan')].join(','));
    lines.push([escapeCsvCell('New Alerts'), escapeCsvCell(newAlertCount), escapeCsvCell('Fresh alerts')].join(','));
    lines.push([escapeCsvCell('Baseline Alerts'), escapeCsvCell(baselineCount), escapeCsvCell('Existing baseline exposures')].join(','));
  }

  return lines.join('\r\n');
}

function renderWorkerPdfTableRow(
  doc: PDFKit.PDFDocument,
  cells: Array<{ text: string; width: number; bold?: boolean }>
): void {
  if (doc.y > 740) {
    doc.addPage();
  }
  const rowY = doc.y;
  let currentX = 40;
  for (const cell of cells) {
    doc
      .fontSize(8)
      .font(cell.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fillColor(cell.bold ? '#0f172a' : '#334155')
      .text(cell.text, currentX, rowY, {
        width: cell.width - 5,
        lineBreak: false,
        ellipsis: true,
      });
    currentX += cell.width;
  }
  doc.y = rowY;
  doc.moveDown(0.85);
}

function buildWorkerPdf(ctx: {
  type: string;
  maskedUserEmail: string;
  watchlistItems: any[];
  alerts: any[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        margin: 40,
        size: 'A4',
        info: {
          Title: `BreachRadar ${ctx.type.toUpperCase()} Report`,
          Author: 'BreachRadar Worker Subsystem',
          Subject: 'Security Exposure Assessment',
          CreationDate: new Date(),
        },
      });

      const buffers: Buffer[] = [];
      doc.on('data', (c) => buffers.push(c));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', (e) => reject(e));

      // Header branding
      doc
        .fillColor('#7c3aed')
        .fontSize(22)
        .font('Helvetica-Bold')
        .text('BREACHRADAR', { continued: true })
        .fillColor('#1e293b')
        .fontSize(16)
        .font('Helvetica')
        .text(' | Security Exposure Report');

      doc.moveDown(0.5);
      const typeTitles: Record<string, string> = {
        exposure_summary: 'Comprehensive Threat Exposure Summary',
        watchlist_status: 'Watched Targets & Inventory Status Audit',
        alert_history: 'Chronological Security Alert & Breach Log',
      };
      doc
        .fillColor('#0f172a')
        .fontSize(14)
        .font('Helvetica-Bold')
        .text(typeTitles[ctx.type] || `Type: ${ctx.type.replace('_', ' ').toUpperCase()}`);
      doc.moveDown(0.3);

      doc.fontSize(9).font('Helvetica');
      doc.fillColor('#475569').text(`Account Target: `, { continued: true });
      doc.fillColor('#0f172a').font('Helvetica-Bold').text(ctx.maskedUserEmail);
      doc.fillColor('#475569').font('Helvetica').text(`Generated Date (UTC): `, { continued: true });
      doc.fillColor('#0f172a').text(new Date().toISOString());
      doc.fillColor('#475569').text(`Data Source: `, { continued: true });
      doc.fillColor('#0f172a').text(DATA_SOURCE_NAME);
      doc.moveDown(0.8);

      // Disclosure box
      const startY = doc.y;
      doc.rect(40, startY, 515, 45).fillColor('#f8fafc').fill().strokeColor('#cbd5e1').stroke();
      doc
        .fillColor('#64748b')
        .fontSize(7.5)
        .font('Helvetica')
        .text(REPORT_DISCLOSURE, 48, startY + 8, { width: 500, lineGap: 2 });
      doc.y = startY + 55;
      doc.moveDown(0.5);

      if (ctx.type === 'watchlist_status') {
        doc.fillColor('#0f172a').fontSize(12).font('Helvetica-Bold').text('Monitored Target Items');
        doc.moveDown(0.4);

        if (ctx.watchlistItems.length === 0) {
          doc.fontSize(10).font('Helvetica').fillColor('#64748b').text('No watchlist items configured yet in your account.');
        } else {
          renderWorkerPdfTableRow(doc, [
            { text: 'Target (Masked)', width: 180, bold: true },
            { text: 'Type', width: 60, bold: true },
            { text: 'Status', width: 60, bold: true },
            { text: 'Scan State', width: 120, bold: true },
            { text: 'Risk Score', width: 95, bold: true },
          ]);
          doc.moveDown(0.2);

          for (const item of ctx.watchlistItems) {
            const rawVal = item.decryptedValue || '';
            const maskedVal = item.type === 'email' ? maskEmail(rawVal) : rawVal;
            let scanStateText = item.scanState || 'never_scanned';
            let riskText = item.riskLevel || 'No Risk';

            if (item.scanState === 'never_scanned') {
              scanStateText = 'Not scanned yet';
              riskText = 'Not enough data';
            } else if (item.scanState === 'clean') {
              scanStateText = 'Clean (Scanned)';
            } else if (item.scanState === 'exposed') {
              scanStateText = `Exposed (${item.lastResultCount || 0} breaches)`;
            } else if (item.scanState === 'scan_failed') {
              scanStateText = 'Scan failed';
            } else if (item.scanState === 'not_supported') {
              scanStateText = 'Not supported';
            }

            renderWorkerPdfTableRow(doc, [
              { text: maskedVal, width: 180 },
              { text: item.type || 'email', width: 60 },
              { text: item.status || 'active', width: 60 },
              { text: scanStateText, width: 120 },
              { text: riskText, width: 95 },
            ]);
          }
        }
      } else if (ctx.type === 'alert_history') {
        const baselineCount = ctx.alerts.filter((a) => a.isBaseline).length;
        const newAlertCount = ctx.alerts.length - baselineCount;

        doc.fillColor('#0f172a').fontSize(12).font('Helvetica-Bold').text(`Alert Activity Record (${ctx.alerts.length} Total Alerts)`);
        doc.moveDown(0.3);
        doc.fontSize(9).font('Helvetica').fillColor('#475569').text(`New Alerts: ${newAlertCount}  |  Baseline Alerts: ${baselineCount}`);
        doc.moveDown(0.5);

        if (ctx.alerts.length === 0) {
          doc.fontSize(10).font('Helvetica').fillColor('#64748b').text('No alerts recorded for this account in the requested timeframe.');
        } else {
          renderWorkerPdfTableRow(doc, [
            { text: 'Detected Date', width: 90, bold: true },
            { text: 'Target (Masked)', width: 130, bold: true },
            { text: 'Breach Incident', width: 130, bold: true },
            { text: 'Classification', width: 85, bold: true },
            { text: 'Severity', width: 80, bold: true },
          ]);
          doc.moveDown(0.2);

          for (const alt of ctx.alerts) {
            const classification = alt.isBaseline ? '[Baseline]' : '[New Alert]';
            const dateStr = alt.createdAt ? new Date(alt.createdAt).toLocaleDateString() : 'Recent';
            renderWorkerPdfTableRow(doc, [
              { text: dateStr, width: 90 },
              { text: alt.target ? maskEmail(alt.target) : 'Target', width: 130 },
              { text: alt.breachName || 'Incident', width: 130 },
              { text: classification, width: 85 },
              { text: alt.severity || 'Medium', width: 80 },
            ]);
          }
        }
      } else {
        // Exposure Summary
        const scannedItems = ctx.watchlistItems.filter((i) => i.scanState !== 'never_scanned');
        const baselineCount = ctx.alerts.filter((a) => a.isBaseline).length;
        const newAlertCount = ctx.alerts.length - baselineCount;

        doc.fillColor('#0f172a').fontSize(12).font('Helvetica-Bold').text('Security Metrics Summary');
        doc.moveDown(0.4);

        renderWorkerPdfTableRow(doc, [
          { text: 'Security Metric', width: 220, bold: true },
          { text: 'Count / Value', width: 100, bold: true },
          { text: 'Audit State', width: 195, bold: true },
        ]);
        doc.moveDown(0.2);

        renderWorkerPdfTableRow(doc, [
          { text: 'Total Monitored Targets', width: 220 },
          { text: String(ctx.watchlistItems.length), width: 100 },
          { text: 'Active targets under inspection', width: 195 },
        ]);
        renderWorkerPdfTableRow(doc, [
          { text: 'Items with Completed Scans', width: 220 },
          { text: String(scannedItems.length), width: 100 },
          { text: `${ctx.watchlistItems.length - scannedItems.length} items not scanned yet`, width: 195 },
        ]);
        renderWorkerPdfTableRow(doc, [
          { text: 'Fresh / New Incident Alerts', width: 220 },
          { text: String(newAlertCount), width: 100 },
          { text: 'Detected on recurring scans', width: 195 },
        ]);
        renderWorkerPdfTableRow(doc, [
          { text: 'Baseline Historical Exposures', width: 220 },
          { text: String(baselineCount), width: 100 },
          { text: 'Discovered during initial enrollment', width: 195 },
        ]);
      }

      // Footer Note
      doc.moveDown(1.5);
      doc
        .fillColor('#94a3b8')
        .fontSize(8)
        .font('Helvetica-Oblique')
        .text('This forensic report was programmatically compiled by BreachRadar. Confidential — For internal security use only.', { align: 'center' });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
