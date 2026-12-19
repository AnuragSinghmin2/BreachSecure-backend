import '@testing-library/jest-dom/vitest';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LoginPage } from '../pages/LoginPage';
import { RequireRole } from '../admin/layout/RequireRole';
import { getHomePathForRole } from '../utils/roleRedirect';

const mockUseAuth = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('Frontend Critical Flow Smoke Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('routes roles to the correct home dashboard path', () => {
    expect(getHomePathForRole('super_admin')).toBe('/admin');
    expect(getHomePathForRole('admin')).toBe('/admin');
    expect(getHomePathForRole('user')).toBe('/dashboard');
    expect(getHomePathForRole(undefined)).toBe('/dashboard');
  });

  it('renders LoginPage form and calls login() with entered credentials', async () => {
    const loginFn = vi.fn().mockResolvedValue({ role: 'user' });
    mockUseAuth.mockReturnValue({
      login: loginFn,
      isAuthenticated: false,
      user: null,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<div>User Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);

    fireEvent.change(emailInput, { target: { value: 'analyst@acme.io' } });
    fireEvent.change(passwordInput, { target: { value: 'StrongPassword#123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(loginFn).toHaveBeenCalledWith('analyst@acme.io', 'StrongPassword#123');
    });
  });

  it('displays API error banner when login fails with invalid credentials', async () => {
    const loginFn = vi.fn().mockRejectedValue(new Error('Invalid email or password.'));
    mockUseAuth.mockReturnValue({
      login: loginFn,
      isAuthenticated: false,
      user: null,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'wrong@acme.io' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'WrongPass#1' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid email or password.');
  });

  it('blocks standard user from /admin via RequireRole and permits admin access', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u1', role: 'user' },
      isAuthenticated: true,
      isLoading: false,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <RequireRole role="admin">
                <div>Admin Secret Console</div>
              </RequireRole>
            }
          />
          <Route path="/dashboard" element={<div>Redirected User Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText('Admin Secret Console')).not.toBeInTheDocument();
    expect(screen.getByText('Redirected User Dashboard')).toBeInTheDocument();
    unmount();

    mockUseAuth.mockReturnValue({
      user: { id: 'a1', role: 'admin' },
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <RequireRole role="admin">
                <div>Admin Secret Console</div>
              </RequireRole>
            }
          />
          <Route path="/dashboard" element={<div>Redirected User Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Admin Secret Console')).toBeInTheDocument();
  });
});
