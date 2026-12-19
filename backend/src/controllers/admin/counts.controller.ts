import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { User } from '../../models/User';
import { Team } from '../../models/Team';
import { Alert } from '../../models/Alert';
import { MonitoringAlert } from '../../models/MonitoringAlert';
import { VerificationRequest } from '../../models/VerificationRequest';
import { SupportTicket } from '../../models/SupportTicket';
import { IntelFinding } from '../../models/IntelFinding';
import { syncTeamsFromOrgs } from './teams.controller';

export async function getSidebarCounts(_req: Request, res: Response): Promise<void> {
  await syncTeamsFromOrgs();

  const dbConnected = mongoose.connection.readyState === 1;

  const [totalUsers, totalTeams, unverifiedUsers] = await Promise.all([
    User.countDocuments(),
    Team.countDocuments({ status: 'active' }),
    User.countDocuments({ emailVerified: false }),
  ]);

  let pendingVerifications = unverifiedUsers;
  let openAlerts = 0;
  let openTickets = 0;

  if (dbConnected) {
    const [pendingVerificationRequests, newAlerts, activeMonAlerts, openTicketCount, newFindings] =
      await Promise.all([
        VerificationRequest.countDocuments({ status: 'pending' }),
        Alert.countDocuments({ status: 'new' }),
        MonitoringAlert.countDocuments({ status: { $in: ['active', 'investigating'] } }),
        SupportTicket.countDocuments({ status: { $in: ['Open', 'Pending', 'In Progress'] } }),
        IntelFinding.countDocuments({ status: 'new' }),
      ]);

    pendingVerifications = pendingVerificationRequests > 0 ? pendingVerificationRequests : unverifiedUsers;
    openAlerts = newAlerts + activeMonAlerts + newFindings;
    openTickets = openTicketCount;
  }

  res.json({
    data: {
      pendingVerifications,
      openLewUsers: totalUsers,
      openAlerts,
      openTickets,
      totalUsers,
      totalTeams,
    },
  });
}
