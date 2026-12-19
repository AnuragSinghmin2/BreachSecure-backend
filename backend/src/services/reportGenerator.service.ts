import PDFDocument from 'pdfkit';
import { Types } from 'mongoose';
import { ReportType, ReportFormat } from '@breachradar/shared';
import { WatchlistItem, IWatchlistItemDocument } from '../models/WatchlistItem';
import { Alert, IAlertDocument } from '../models/Alert';
import { User } from '../models/User';
import { emailSearchService } from './emailSearch.service';
import { isTestDemoDomain } from './domain.service';
import { logger } from '../utils/logger';

export interface GenerateReportOptions {
  reportId: string;
  userId: string;
  type: ReportType;
  format: ReportFormat;
  dateRange?: {
    from?: Date | null;
    to?: Date | null;
  };
}

export interface GeneratedReportResult {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

const REPORT_DISCLOSURE =
  'Notice & Data Limitations: This report is compiled from BreachRadar catalog metadata and public breach intelligence sources. Source: Have I Been Pwned (https://haveibeenpwned.com, licensed under CC BY 4.0) and Source: XposedOrNot (https://xposedornot.com). Free public breach sources have limited coverage and are not conclusive proof that no exposure exists.';

const DATA_SOURCE_NAME =
  'Source: Have I Been Pwned (https://haveibeenpwned.com, CC BY 4.0) & Source: XposedOrNot (https://xposedornot.com)';

/**
 * Escapes a single CSV cell according to RFC 4180 and protects against formula injection.
 * Any cell starting with =, +, -, @, \t, or \r is prefixed with a single quote.
 */
export function escapeCsvCell(val: any): string {
  if (val === null || val === undefined) return '""';
  let s = String(val).trim();
  // Formula injection prevention (CSV injection / spreadsheet formula execution)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export class ReportGeneratorService {
  /**
   * Generates a report file (PDF or CSV) based on real database records for the given user.
   */
  async generateReport(options: GenerateReportOptions): Promise<GeneratedReportResult> {
    const { userId, type, format, dateRange } = options;
    const userObjectId = new Types.ObjectId(userId);

    // 1. Fetch user account metadata (for masked header)
    const userDoc = await User.findById(userObjectId).lean();
    const maskedUserEmail = userDoc?.email
      ? emailSearchService.maskEmail(userDoc.email)
      : 'u***@breachradar.local';

    // 2. Fetch authentic Watchlist items (strictly excluding any synthetic demo domains)
    const rawWatchlistItems = await WatchlistItem.find({ owner: userObjectId }).sort({ createdAt: -1 });
    const watchlistItems: IWatchlistItemDocument[] = rawWatchlistItems.filter((item) => {
      const val = item.value || '';
      return !isTestDemoDomain(val);
    });

    // 3. Fetch authentic Alerts (with date range if specified, excluding demo data)
    const alertQuery: any = { owner: userObjectId };
    if (dateRange?.from || dateRange?.to) {
      alertQuery.createdAt = {};
      if (dateRange.from) alertQuery.createdAt.$gte = dateRange.from;
      if (dateRange.to) alertQuery.createdAt.$lte = dateRange.to;
    }

    const rawAlerts = await Alert.find(alertQuery)
      .populate('watchlistItem')
      .sort({ createdAt: -1 });

    const alerts: IAlertDocument[] = rawAlerts.filter((alt: any) => {
      const itemVal = (alt.watchlistItem as any)?.value || '';
      return !isTestDemoDomain(itemVal) && !alt.breachDetails?.isFabricated;
    });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeBaseName = `breachradar_${type}_${timestamp}`;

    if (format === 'csv') {
      const csvContent = this.generateCsvContent({
        type,
        maskedUserEmail,
        watchlistItems,
        alerts,
        dateRange,
      });
      const buffer = Buffer.from(csvContent, 'utf-8');
      return {
        buffer,
        fileName: `${safeBaseName}.csv`,
        contentType: 'text/csv; charset=utf-8',
        sizeBytes: buffer.length,
      };
    } else {
      const pdfBuffer = await this.generatePdfContent({
        type,
        maskedUserEmail,
        watchlistItems,
        alerts,
        dateRange,
      });
      return {
        buffer: pdfBuffer,
        fileName: `${safeBaseName}.pdf`,
        contentType: 'application/pdf',
        sizeBytes: pdfBuffer.length,
      };
    }
  }

  // =========================================================================
  // CSV GENERATION
  // =========================================================================
  private generateCsvContent(ctx: {
    type: ReportType;
    maskedUserEmail: string;
    watchlistItems: IWatchlistItemDocument[];
    alerts: IAlertDocument[];
    dateRange?: { from?: Date | null; to?: Date | null };
  }): string {
    const lines: string[] = [];
    const generatedAt = new Date().toISOString();

    // Universal Header
    lines.push(escapeCsvCell('BreachRadar Security Exposure Report'));
    lines.push([escapeCsvCell('Report Type'), escapeCsvCell(ctx.type)].join(','));
    lines.push([escapeCsvCell('Account Target'), escapeCsvCell(ctx.maskedUserEmail)].join(','));
    lines.push([escapeCsvCell('Generated At (UTC)'), escapeCsvCell(generatedAt)].join(','));
    lines.push([escapeCsvCell('Data Source'), escapeCsvCell(DATA_SOURCE_NAME)].join(','));
    lines.push([escapeCsvCell('Notice & Limitations'), escapeCsvCell(REPORT_DISCLOSURE)].join(','));
    lines.push(''); // Empty line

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
          const rawVal = item.value || '';
          const maskedVal = item.type === 'email' ? emailSearchService.maskEmail(rawVal) : rawVal;

          let scanStateText: string = item.scanState;
          let riskText: string = item.riskLevel;

          if (item.scanState === 'never_scanned') {
            scanStateText = 'Not scanned yet';
            riskText = 'Not enough data';
          } else if (item.scanState === 'clean') {
            scanStateText = `Checked clean (${item.lastCheckedAt ? new Date(item.lastCheckedAt).toISOString() : 'scanned'})`;
          } else if (item.scanState === 'exposed') {
            scanStateText = `Exposed (${item.lastResultCount} breaches)`;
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
              escapeCsvCell(item.createdAt ? new Date(item.createdAt).toISOString() : new Date().toISOString()),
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
      lines.push([escapeCsvCell('Summary: Baseline (Historical) Alerts'), escapeCsvCell(baselineCount)].join(','));
      lines.push('');

      lines.push(
        [
          escapeCsvCell('Alert ID'),
          escapeCsvCell('Date Detected'),
          escapeCsvCell('Target (Masked)'),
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
          const itemDoc = alt.watchlistItem as any;
          const targetVal = itemDoc?.value
            ? itemDoc.type === 'email'
              ? emailSearchService.maskEmail(itemDoc.value)
              : itemDoc.value
            : 'Target';

          const classification = alt.isBaseline
            ? 'Baseline Exposure (Existing Breach)'
            : 'New Exposure Alert';

          const dataClassesStr = (alt.breachDetails?.dataClasses || []).join('; ');

          lines.push(
            [
              escapeCsvCell(alt._id.toString()),
              escapeCsvCell(alt.createdAt ? new Date(alt.createdAt).toISOString() : new Date().toISOString()),
              escapeCsvCell(targetVal),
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
      // Exposure Summary (Default)
      const scannedItems = ctx.watchlistItems.filter((i) => i.scanState !== 'never_scanned');
      const baselineCount = ctx.alerts.filter((a) => a.isBaseline).length;
      const newAlertCount = ctx.alerts.length - baselineCount;

      lines.push([escapeCsvCell('Metric'), escapeCsvCell('Value'), escapeCsvCell('Description')].join(','));
      lines.push(
        [
          escapeCsvCell('Total Watched Items'),
          escapeCsvCell(ctx.watchlistItems.length),
          escapeCsvCell('Configured items under active monitoring'),
        ].join(',')
      );
      lines.push(
        [
          escapeCsvCell('Scanned Items'),
          escapeCsvCell(scannedItems.length),
          escapeCsvCell('Items with completed scan cycle'),
        ].join(',')
      );
      lines.push(
        [
          escapeCsvCell('Unscanned Items'),
          escapeCsvCell(ctx.watchlistItems.length - scannedItems.length),
          escapeCsvCell('Items pending first scheduled scan'),
        ].join(',')
      );
      lines.push(
        [
          escapeCsvCell('New Alerts'),
          escapeCsvCell(newAlertCount),
          escapeCsvCell('Fresh alerts detected on subsequent scans'),
        ].join(',')
      );
      lines.push(
        [
          escapeCsvCell('Baseline Alerts'),
          escapeCsvCell(baselineCount),
          escapeCsvCell('Existing exposures discovered during initial enrollment'),
        ].join(',')
      );
      lines.push('');

      // Section: Watched Targets Overview
      lines.push(
        [
          escapeCsvCell('Watched Target'),
          escapeCsvCell('Type'),
          escapeCsvCell('Scan State'),
          escapeCsvCell('Breach Count'),
          escapeCsvCell('Risk Evaluation'),
        ].join(',')
      );

      for (const item of ctx.watchlistItems) {
        const rawVal = item.value || '';
        const maskedVal = item.type === 'email' ? emailSearchService.maskEmail(rawVal) : rawVal;
        const scanStateLabel =
          item.scanState === 'never_scanned'
            ? 'Not scanned yet'
            : item.scanState === 'clean'
            ? 'Clean'
            : item.scanState === 'exposed'
            ? 'Exposed'
            : item.scanState === 'scan_failed'
            ? 'Scan failed'
            : 'Not supported';

        const riskLabel = item.scanState === 'never_scanned' ? 'Not enough data' : item.riskLevel;

        lines.push(
          [
            escapeCsvCell(maskedVal),
            escapeCsvCell(item.type),
            escapeCsvCell(scanStateLabel),
            escapeCsvCell(item.lastResultCount || 0),
            escapeCsvCell(riskLabel),
          ].join(',')
        );
      }
    }

    return lines.join('\r\n');
  }

  // =========================================================================
  // PDF GENERATION (Pure lightweight PDFKit - No Browser / Headless Chrome)
  // =========================================================================
  private generatePdfContent(ctx: {
    type: ReportType;
    maskedUserEmail: string;
    watchlistItems: IWatchlistItemDocument[];
    alerts: IAlertDocument[];
    dateRange?: { from?: Date | null; to?: Date | null };
  }): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          margin: 40,
          size: 'A4',
          info: {
            Title: `BreachRadar ${ctx.type.toUpperCase()} Report`,
            Author: 'BreachRadar Threat Intelligence Engine',
            Subject: 'Security Exposure Assessment',
            CreationDate: new Date(),
          },
        });

        const buffers: Buffer[] = [];
        doc.on('data', (chunk) => buffers.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', (err) => reject(err));

        const generatedAt = new Date().toISOString();

        // 1. HEADER BRANDING
        doc
          .fillColor('#7c3aed')
          .fontSize(22)
          .font('Helvetica-Bold')
          .text('BREACHRADAR', { continued: true })
          .fillColor('#1e293b')
          .fontSize(16)
          .font('Helvetica')
          .text(' | Security Exposure Report', { align: 'left' });

        doc.moveDown(0.5);

        // Report Subtitle
        const typeTitles: Record<ReportType, string> = {
          exposure_summary: 'Comprehensive Threat Exposure Summary',
          watchlist_status: 'Watched Targets & Inventory Status Audit',
          alert_history: 'Chronological Security Alert & Breach Log',
        };

        doc
          .fillColor('#0f172a')
          .fontSize(14)
          .font('Helvetica-Bold')
          .text(typeTitles[ctx.type]);

        doc.moveDown(0.3);

        // Metadata grid
        doc.fontSize(9).font('Helvetica');
        doc.fillColor('#475569').text(`Account Target: `, { continued: true });
        doc.fillColor('#0f172a').font('Helvetica-Bold').text(ctx.maskedUserEmail);

        doc.fillColor('#475569').font('Helvetica').text(`Generated Date: `, { continued: true });
        doc.fillColor('#0f172a').text(generatedAt);

        doc.fillColor('#475569').text(`Data Source: `, { continued: true });
        doc.fillColor('#0f172a').text(DATA_SOURCE_NAME);

        doc.moveDown(0.8);

        // 2. DISCLOSURE & LIMITATIONS CALLOUT BOX
        const startY = doc.y;
        doc
          .rect(40, startY, 515, 45)
          .fillColor('#f8fafc')
          .fill()
          .strokeColor('#cbd5e1')
          .stroke();

        doc
          .fillColor('#64748b')
          .fontSize(7.5)
          .font('Helvetica')
          .text(REPORT_DISCLOSURE, 48, startY + 8, {
            width: 500,
            lineGap: 2,
          });

        doc.y = startY + 55;
        doc.moveDown(0.5);

        // 3. BODY SECTIONS BASED ON TYPE
        if (ctx.type === 'watchlist_status') {
          doc
            .fillColor('#0f172a')
            .fontSize(12)
            .font('Helvetica-Bold')
            .text('Monitored Target Items');
          doc.moveDown(0.4);

          if (ctx.watchlistItems.length === 0) {
            doc
              .fontSize(10)
              .font('Helvetica')
              .fillColor('#64748b')
              .text('No watchlist items configured yet in your account.');
          } else {
            // Table Header
            this.renderPdfTableRow(doc, [
              { text: 'Target (Masked)', width: 180, bold: true },
              { text: 'Type', width: 60, bold: true },
              { text: 'Status', width: 60, bold: true },
              { text: 'Scan State', width: 120, bold: true },
              { text: 'Risk Score', width: 95, bold: true },
            ]);
            doc.moveDown(0.2);

            for (const item of ctx.watchlistItems) {
              const rawVal = item.value || '';
              const maskedVal = item.type === 'email' ? emailSearchService.maskEmail(rawVal) : rawVal;

              let scanStateText: string = item.scanState;
              let riskText: string = item.riskLevel;

              if (item.scanState === 'never_scanned') {
                scanStateText = 'Not scanned yet';
                riskText = 'Not enough data';
              } else if (item.scanState === 'clean') {
                scanStateText = 'Clean (Scanned)';
              } else if (item.scanState === 'exposed') {
                scanStateText = `Exposed (${item.lastResultCount} breaches)`;
              } else if (item.scanState === 'scan_failed') {
                scanStateText = 'Scan failed';
              } else if (item.scanState === 'not_supported') {
                scanStateText = 'Not supported';
              }

              this.renderPdfTableRow(doc, [
                { text: maskedVal, width: 180 },
                { text: item.type, width: 60 },
                { text: item.status, width: 60 },
                { text: scanStateText, width: 120 },
                { text: riskText, width: 95 },
              ]);
            }
          }
        } else if (ctx.type === 'alert_history') {
          const baselineCount = ctx.alerts.filter((a) => a.isBaseline).length;
          const newAlertCount = ctx.alerts.length - baselineCount;

          doc
            .fillColor('#0f172a')
            .fontSize(12)
            .font('Helvetica-Bold')
            .text(`Alert Activity Record (${ctx.alerts.length} Total Alerts)`);
          doc.moveDown(0.3);

          doc
            .fontSize(9)
            .font('Helvetica')
            .fillColor('#475569')
            .text(`New Alerts: ${newAlertCount}  |  Baseline (Initial) Alerts: ${baselineCount}`);
          doc.moveDown(0.5);

          if (ctx.alerts.length === 0) {
            doc
              .fontSize(10)
              .font('Helvetica')
              .fillColor('#64748b')
              .text('No alerts recorded for this account in the requested timeframe.');
          } else {
            this.renderPdfTableRow(doc, [
              { text: 'Detected Date', width: 90, bold: true },
              { text: 'Target (Masked)', width: 130, bold: true },
              { text: 'Breach Incident', width: 130, bold: true },
              { text: 'Type', width: 85, bold: true },
              { text: 'Severity', width: 80, bold: true },
            ]);
            doc.moveDown(0.2);

            for (const alt of ctx.alerts) {
              const itemDoc = alt.watchlistItem as any;
              const targetVal = itemDoc?.value
                ? itemDoc.type === 'email'
                  ? emailSearchService.maskEmail(itemDoc.value)
                  : itemDoc.value
                : 'Target';

              const classification = alt.isBaseline ? '[Baseline]' : '[New Alert]';
              const dateStr = new Date(alt.createdAt).toLocaleDateString();

              this.renderPdfTableRow(doc, [
                { text: dateStr, width: 90 },
                { text: targetVal, width: 130 },
                { text: alt.breachName, width: 130 },
                { text: classification, width: 85 },
                { text: alt.severity, width: 80 },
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

          this.renderPdfTableRow(doc, [
            { text: 'Security Metric', width: 220, bold: true },
            { text: 'Count / Value', width: 100, bold: true },
            { text: 'Audit State', width: 195, bold: true },
          ]);
          doc.moveDown(0.2);

          this.renderPdfTableRow(doc, [
            { text: 'Total Monitored Targets', width: 220 },
            { text: String(ctx.watchlistItems.length), width: 100 },
            { text: 'Active targets under inspection', width: 195 },
          ]);

          this.renderPdfTableRow(doc, [
            { text: 'Items with Completed Scans', width: 220 },
            { text: String(scannedItems.length), width: 100 },
            { text: `${ctx.watchlistItems.length - scannedItems.length} items not scanned yet`, width: 195 },
          ]);

          this.renderPdfTableRow(doc, [
            { text: 'Fresh / New Incident Alerts', width: 220 },
            { text: String(newAlertCount), width: 100 },
            { text: 'Detected on recurring scans', width: 195 },
          ]);

          this.renderPdfTableRow(doc, [
            { text: 'Baseline Historical Exposures', width: 220 },
            { text: String(baselineCount), width: 100 },
            { text: 'Discovered during initial enrollment', width: 195 },
          ]);

          doc.moveDown(1);

          // Targets breakdown
          doc.fillColor('#0f172a').fontSize(11).font('Helvetica-Bold').text('Watched Asset Exposure Footprint');
          doc.moveDown(0.4);

          this.renderPdfTableRow(doc, [
            { text: 'Target (Masked)', width: 180, bold: true },
            { text: 'Type', width: 70, bold: true },
            { text: 'Scan State', width: 130, bold: true },
            { text: 'Risk Posture', width: 135, bold: true },
          ]);
          doc.moveDown(0.2);

          for (const item of ctx.watchlistItems.slice(0, 15)) {
            const rawVal = item.value || '';
            const maskedVal = item.type === 'email' ? emailSearchService.maskEmail(rawVal) : rawVal;
            const scanStateText =
              item.scanState === 'never_scanned'
                ? 'Not scanned yet'
                : item.scanState === 'clean'
                ? 'Clean'
                : item.scanState === 'exposed'
                ? `Exposed (${item.lastResultCount})`
                : item.scanState;
            const riskText = item.scanState === 'never_scanned' ? 'Not enough data' : item.riskLevel;

            this.renderPdfTableRow(doc, [
              { text: maskedVal, width: 180 },
              { text: item.type, width: 70 },
              { text: scanStateText, width: 130 },
              { text: riskText, width: 135 },
            ]);
          }
        }

        // 4. FOOTER NOTE
        doc.moveDown(1.5);
        doc
          .fillColor('#94a3b8')
          .fontSize(8)
          .font('Helvetica-Oblique')
          .text(
            'This forensic report was programmatically compiled by BreachRadar. Confidential — For internal security use only.',
            { align: 'center' }
          );

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private renderPdfTableRow(
    doc: PDFKit.PDFDocument,
    cells: Array<{ text: string; width: number; bold?: boolean }>
  ): void {
    // Auto page-break protection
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
}

export const reportGeneratorService = new ReportGeneratorService();
