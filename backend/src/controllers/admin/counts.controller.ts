import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { User } from '../../models/User';
import { Team } from '../../models/Team';
import { Alert } from '../../models/Alert';
import { MonitoringAlert } from '../../models/MonitoringAlert';
import { VerificationRequest } from '../../models/VerificationRequest';
import { SupportTicket } from '../../models/SupportTicket';
import { IntelFinding } from '../../models/IntelFinding';
import { LewUser } from '../../models/LewUser';
import { AuditLog } from '../../models/AuditLog';
import { syncTeamsFromOrgs } from './teams.controller';

export async function getSidebarCounts(_req: Request, res: Response): Promise<void> {
  await syncTeamsFromOrgs();

  const dbConnected = mongoose.connection.readyState === 1;
  const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [totalUsers, totalTeams, unverifiedUsers] = await Promise.all([
    User.countDocuments(),
    Team.countDocuments({ status: 'active' }),
    User.countDocuments({ emailVerified: false }),
  ]);

  let pendingVerifications = unverifiedUsers;
  let openAlerts = 0;
  let openTickets = 0;
  let openLewUsers = 0;
  let newAuditLogsCount = 0;

  if (dbConnected) {
    const [
      pendingVerificationRequests,
      newAlerts,
      activeMonAlerts,
      openTicketCount,
      newFindings,
      lewUsersCount,
      recentAuditLogsCount,
    ] = await Promise.all([
      VerificationRequest.countDocuments({ status: 'pending' }),
      Alert.countDocuments({ status: 'new' }),
      MonitoringAlert.countDocuments({ status: { $in: ['active', 'investigating'] } }),
      SupportTicket.countDocuments({ status: { $in: ['Open', 'Pending', 'In Progress'] } }),
      IntelFinding.countDocuments({ status: 'new' }),
      LewUser.countDocuments(),
      AuditLog.countDocuments({ createdAt: { $gte: last24h } }),
    ]);

    pendingVerifications = pendingVerificationRequests > 0 ? pendingVerificationRequests : unverifiedUsers;
    openAlerts = newAlerts + activeMonAlerts + newFindings;
    openTickets = openTicketCount;
    openLewUsers = lewUsersCount;
    newAuditLogsCount = recentAuditLogsCount;
  }

  res.json({
    data: {
      pendingVerifications,
      openLewUsers,
      openAlerts,
      openTickets,
      hasNewAuditLogs: newAuditLogsCount > 0,
      newAuditLogsCount,
      totalUsers,
      totalTeams,
    },
  });
}
