import React from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../layout/PageHeader';

export const AdminNotFoundPage: React.FC = () => {
  return (
    <div>
      <PageHeader title="Page not found" subtitle="This admin route does not exist or is not available yet." />
      <div className="admin-card p-8 max-w-lg">
        <p className="text-sm text-[var(--muted)]">
          The URL is unknown under <span className="font-mono text-[var(--text)]">/admin</span>. Use the sidebar to
          open a valid section.
        </p>
        <Link to="/admin" className="mt-4 inline-flex text-sm font-semibold text-[var(--primary-2)]">
          Return to Overview
        </Link>
      </div>
    </div>
  );
};
