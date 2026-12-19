import React, { FormEvent, useState } from 'react';
import { Outlet, NavLink, Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  Github,
  Linkedin,
  Menu,
  X,
  Shield,
  Twitter,
  Send,
  Globe2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const PublicLayout: React.FC = () => {
  const { isAuthenticated, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubmitted, setNewsletterSubmitted] = useState(false);

  const handleNewsletterSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail) return;
    setNewsletterSubmitted(true);
    setTimeout(() => {
      setNewsletterEmail('');
      setNewsletterSubmitted(false);
    }, 4000);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#030712] text-foreground relative selection:bg-purple-600/30 selection:text-white">
      {/* Top Ambient Glows */}
      <div className="fixed top-0 left-1/4 w-[600px] h-[350px] bg-purple-600/10 blur-[130px] rounded-full pointer-events-none -z-10" />
      <div className="fixed top-20 right-1/4 w-[500px] h-[300px] bg-indigo-600/10 blur-[120px] rounded-full pointer-events-none -z-10" />

      {/* Header matching Reference Image 1 */}
      <header className="h-20 border-b border-purple-900/20 bg-[#030712]/85 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-4">
          {/* Logo */}
          <Link to="/" className="flex items-center space-x-3 shrink-0 group">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-600 to-violet-700 flex items-center justify-center shadow-lg shadow-purple-500/25 border border-purple-400/30 group-hover:shadow-purple-500/40 transition-all">
              <Shield className="w-5 h-5 text-white fill-white/20" />
            </span>
            <span className="font-extrabold text-xl text-white tracking-tight flex items-center">
              Breach<span className="text-white font-extrabold">Radar</span>
            </span>
          </Link>

          {/* Desktop Navigation Links matching Image 1 */}
          <nav className="hidden lg:flex items-center space-x-8 text-[13px] font-medium text-slate-300">
            <div className="relative group cursor-pointer">
              <NavLink
                to="/features"
                className="hover:text-white transition-colors flex items-center space-x-1.5 py-2"
              >
                <span>Breach Monitor</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-purple-400 group-hover:rotate-180 transition-all duration-200" />
              </NavLink>
            </div>

            <div className="relative group cursor-pointer">
              <NavLink
                to="/features"
                className="hover:text-white transition-colors flex items-center space-x-1.5 py-2"
              >
                <span>Leak Detection</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-purple-400 group-hover:rotate-180 transition-all duration-200" />
              </NavLink>
            </div>

            <NavLink
              to="/pricing"
              className={({ isActive }) =>
                `hover:text-white transition-colors py-2 ${isActive ? 'text-purple-400 font-semibold' : ''}`
              }
            >
              Plans
            </NavLink>

            <div className="relative group cursor-pointer">
              <NavLink
                to="/resources"
                className="hover:text-white transition-colors flex items-center space-x-1.5 py-2"
              >
                <span>Intel Hub</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-purple-400 group-hover:rotate-180 transition-all duration-200" />
              </NavLink>
            </div>

            <div className="relative group cursor-pointer">
              <NavLink
                to="/trust-center"
                className="hover:text-white transition-colors flex items-center space-x-1.5 py-2"
              >
                <span>Trust</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-purple-400 group-hover:rotate-180 transition-all duration-200" />
              </NavLink>
            </div>
          </nav>

          {/* Header Action Buttons */}
          <div className="hidden sm:flex items-center space-x-4 shrink-0">
            {isAuthenticated ? (
              <div className="flex items-center space-x-3">
                <Link
                  to="/dashboard"
                  className="px-5 py-2.5 text-xs font-semibold rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-lg shadow-purple-600/30 border border-purple-400/30 transition-all duration-200 inline-flex items-center space-x-2"
                >
                  <span>Dashboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="text-xs font-semibold text-slate-400 hover:text-white px-3 py-2 rounded-lg hover:bg-white/5 transition-colors"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-xs font-medium text-slate-300 hover:text-white transition-colors px-3 py-2"
                >
                  Log In
                </Link>
                <Link
                  to="/register"
                  className="px-5 py-2.5 text-xs font-bold rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-lg shadow-purple-600/30 hover:shadow-purple-600/50 border border-purple-400/40 hover:-translate-y-0.5 transition-all duration-200 inline-flex items-center space-x-2"
                >
                  <span>Instant Assessment</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="flex sm:hidden items-center space-x-2">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 text-white border border-purple-400/30"
              >
                Dashboard
              </Link>
            ) : (
              <Link
                to="/register"
                className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 text-white border border-purple-400/30"
              >
                Assessment
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg bg-slate-900 border border-purple-900/30 text-slate-300 hover:text-white focus:outline-none"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="sm:hidden absolute top-20 left-0 w-full bg-[#070b1e]/95 backdrop-blur-2xl border-b border-purple-900/40 p-5 space-y-4 shadow-2xl transition-all">
            <nav className="flex flex-col space-y-3 text-sm font-medium text-slate-200">
              <Link
                to="/features"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between p-2 rounded-lg hover:bg-purple-950/40"
              >
                <span>Breach Monitor</span>
                <ChevronDown className="w-4 h-4 text-slate-400" />
              </Link>
              <Link
                to="/features"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between p-2 rounded-lg hover:bg-purple-950/40"
              >
                <span>Leak Detection</span>
                <ChevronDown className="w-4 h-4 text-slate-400" />
              </Link>
              <Link
                to="/pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg hover:bg-purple-950/40"
              >
                Plans
              </Link>
              <Link
                to="/resources"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between p-2 rounded-lg hover:bg-purple-950/40"
              >
                <span>Intel Hub</span>
                <ChevronDown className="w-4 h-4 text-slate-400" />
              </Link>
              <Link
                to="/trust-center"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between p-2 rounded-lg hover:bg-purple-950/40"
              >
                <span>Trust</span>
                <ChevronDown className="w-4 h-4 text-slate-400" />
              </Link>
            </nav>

            <div className="pt-4 border-t border-purple-900/30 flex flex-col space-y-2">
              {isAuthenticated ? (
                <>
                  <Link
                    to="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2.5 text-xs font-bold text-white rounded-lg bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 shadow-md shadow-purple-600/30"
                  >
                    Go to Dashboard →
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout();
                    }}
                    className="w-full text-center py-2 text-xs font-semibold text-slate-300 hover:text-white rounded-lg bg-slate-900/80 border border-slate-800"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2.5 text-xs font-semibold text-slate-300 hover:text-white rounded-lg bg-slate-900/80 border border-slate-800"
                  >
                    Log In
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2.5 text-xs font-bold text-white rounded-lg bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 shadow-md shadow-purple-600/30"
                  >
                    Instant Assessment →
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Page Body */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Footer matching Image 2 */}
      <footer className="relative border-t border-purple-950/60 bg-[#02050f] text-slate-400 overflow-hidden">
        {/* Ambient bottom glow */}
        <div className="absolute bottom-0 left-1/3 w-[500px] h-[250px] bg-purple-900/10 blur-[140px] pointer-events-none -z-10" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-12">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8 pb-12 border-b border-slate-900/80">
            {/* Brand Column (4 cols) */}
            <div className="lg:col-span-4 space-y-5">
              <Link to="/" className="flex items-center space-x-3">
                <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 via-purple-600 to-violet-700 flex items-center justify-center shadow-md shadow-purple-500/20 border border-purple-400/30">
                  <Shield className="w-4 h-4 text-white fill-white/20" />
                </span>
                <span className="font-extrabold text-xl text-white tracking-tight">
                  Breach<span className="text-white font-extrabold">Radar</span>
                </span>
              </Link>
              <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
                BreachRadar is an AI-powered threat intelligence platform that helps organizations detect exposed credentials, monitor dark web mentions, and mitigate breaches.
              </p>
              <div className="flex items-center space-x-3 pt-2">
                <a
                  href="https://twitter.com"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Twitter"
                  className="w-8 h-8 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-center text-slate-400 hover:text-white hover:border-purple-500/50 hover:bg-purple-950/30 transition-all"
                >
                  <Twitter className="w-4 h-4" />
                </a>
                <a
                  href="https://linkedin.com"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="LinkedIn"
                  className="w-8 h-8 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-center text-slate-400 hover:text-white hover:border-purple-500/50 hover:bg-purple-950/30 transition-all"
                >
                  <Linkedin className="w-4 h-4" />
                </a>
                <a
                  href="https://github.com"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="GitHub"
                  className="w-8 h-8 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-center text-slate-400 hover:text-white hover:border-purple-500/50 hover:bg-purple-950/30 transition-all"
                >
                  <Github className="w-4 h-4" />
                </a>
                <a
                  href="https://discord.com"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Community"
                  className="w-8 h-8 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-center text-slate-400 hover:text-white hover:border-purple-500/50 hover:bg-purple-950/30 transition-all"
                >
                  <Send className="w-4 h-4" />
                </a>
              </div>
            </div>

            {/* Link Column 1: Breach Monitor (2 cols) */}
            <div className="lg:col-span-2 space-y-3.5">
              <h3 className="text-[11px] font-mono font-bold tracking-wider uppercase text-purple-400">
                Breach Monitor
              </h3>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <Link to="/dark-web" className="hover:text-white transition-colors">
                    Dark Web Monitoring
                  </Link>
                </li>
                <li>
                  <Link to="/features" className="hover:text-white transition-colors">
                    Credential Leaks
                  </Link>
                </li>
                <li>
                  <Link to="/monitoring" className="hover:text-white transition-colors">
                    Domain Monitoring
                  </Link>
                </li>
                <li>
                  <Link to="/features" className="hover:text-white transition-colors">
                    Typosquatting
                  </Link>
                </li>
                <li>
                  <Link to="/monitoring" className="hover:text-white transition-colors">
                    Attack Surface
                  </Link>
                </li>
              </ul>
            </div>

            {/* Link Column 2: Intel Hub (2 cols) */}
            <div className="lg:col-span-2 space-y-3.5">
              <h3 className="text-[11px] font-mono font-bold tracking-wider uppercase text-purple-400">
                Intel Hub
              </h3>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <Link to="/breaches" className="hover:text-white transition-colors">
                    Threat Database
                  </Link>
                </li>
                <li>
                  <Link to="/resources" className="hover:text-white transition-colors">
                    CVE Tracker
                  </Link>
                </li>
                <li>
                  <Link to="/reports" className="hover:text-white transition-colors">
                    Breach Reports
                  </Link>
                </li>
                <li>
                  <Link to="/resources" className="hover:text-white transition-colors">
                    Security Advisories
                  </Link>
                </li>
                <li>
                  <Link to="/api-access" className="hover:text-white transition-colors">
                    API Reference
                  </Link>
                </li>
              </ul>
            </div>

            {/* Link Column 3: Company & Legal (2 cols) */}
            <div className="lg:col-span-1 space-y-3.5">
              <h3 className="text-[11px] font-mono font-bold tracking-wider uppercase text-purple-400">
                Company
              </h3>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <Link to="/about" className="hover:text-white transition-colors">
                    About
                  </Link>
                </li>
                <li>
                  <Link to="/trust-center" className="hover:text-white transition-colors">
                    Threat Intel
                  </Link>
                </li>
                <li>
                  <Link to="/trust-center" className="hover:text-white transition-colors">
                    Careers
                  </Link>
                </li>
                <li>
                  <Link to="/trust-center" className="hover:text-white transition-colors">
                    Partners
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-white transition-colors">
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>

            {/* Link Column 4: Legal (1 col) */}
            <div className="lg:col-span-1 space-y-3.5">
              <h3 className="text-[11px] font-mono font-bold tracking-wider uppercase text-purple-400">
                Legal
              </h3>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <Link to="/privacy" className="hover:text-white transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-white transition-colors">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link to="/trust-center" className="hover:text-white transition-colors">
                    Security
                  </Link>
                </li>
                <li>
                  <Link to="/trust-center" className="hover:text-white transition-colors">
                    Compliance
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-white transition-colors">
                    Cookies
                  </Link>
                </li>
              </ul>
            </div>

            {/* Newsletter Column (2 cols) */}
            <div className="lg:col-span-2 space-y-3.5">
              <div className="p-4 rounded-xl bg-gradient-to-b from-[#0b1028] to-[#080c1f] border border-purple-900/30">
                <h3 className="text-xs font-bold text-white mb-1.5">Stay Informed</h3>
                <p className="text-[11px] text-slate-400 mb-3 leading-relaxed">
                  Get weekly dark web intelligence reports and critical vulnerability updates.
                </p>
                <form onSubmit={handleNewsletterSubmit} className="space-y-2">
                  <div className="flex items-center rounded-lg bg-[#030612] border border-slate-800 focus-within:border-purple-500 overflow-hidden">
                    <input
                      type="email"
                      value={newsletterEmail}
                      onChange={(e) => setNewsletterEmail(e.target.value)}
                      placeholder="Enter your email"
                      required
                      className="w-full bg-transparent px-3 py-2 text-[11px] text-white placeholder-slate-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Subscribe"
                      className="px-3 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:brightness-110 transition-all flex items-center justify-center shrink-0"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {newsletterSubmitted && (
                    <p className="text-[10px] text-emerald-400 font-medium">
                      Subscribed to threat alerts!
                    </p>
                  )}
                </form>
              </div>
            </div>
          </div>

          {/* Bottom Bar matching Image 2 */}
          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
            <p>© 2025 BreachRadar. All rights reserved.</p>
            <div className="flex items-center space-x-6">
              <Link to="/status" className="hover:text-slate-300 transition-colors">
                Status Page
              </Link>
              <Link to="/trust-center" className="hover:text-slate-300 transition-colors">
                Security
              </Link>
              <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full border border-slate-800 bg-slate-900/50 text-slate-300 text-[11px]">
                <Globe2 className="w-3 h-3 text-purple-400" />
                <span>English</span>
                <ChevronDown className="w-3 h-3 text-slate-500" />
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
