import slugify from 'slugify';
import { Workspace, IWorkspaceDocument } from '../models/Workspace';

export class WorkspaceService {
  async createWorkspace(organizationId: string, name: string): Promise<IWorkspaceDocument> {
    let slug = slugify(name, { lower: true, strict: true });

    const existing = await Workspace.findOne({ organizationId, slug });
    if (existing) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    return Workspace.create({
      organizationId,
      name,
      slug,
      status: 'active',
    });
  }

  async getWorkspacesForOrganization(organizationId: string): Promise<IWorkspaceDocument[]> {
    return Workspace.find({ organizationId, status: 'active' }).exec();
  }

  async getDefaultWorkspaceForOrg(organizationId: string): Promise<IWorkspaceDocument | null> {
    return Workspace.findOne({ organizationId, status: 'active' }).exec();
  }
}

export const workspaceService = new WorkspaceService();
