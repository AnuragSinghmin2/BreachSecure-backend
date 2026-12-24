import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Shield,
  Search,
  CheckCircle,
  AlertTriangle,
  LockKeyhole,
  Globe2,
  LayoutDashboard,
  Radar,
  Settings,
  ChevronDown,
  BellRing,
  BrainCircuit,
  TrendingUp,
  Server,
  Workflow,
  Check,
  RotateCcw,
  Clock3,
  Building2,
  Sparkles,
  Zap,
  Activity,
  CreditCard,
  Flame,
  KeyRound,
  Layers,
  FileText,
  SlidersHorizontal,
} from 'lucide-react';

const landingPlans = [
  {
    name: 'Starter',
    description: 'Essential protection for individuals and small teams and basic monitoring.',
    monthlyPrice: 39,
    features: [
      'Dark Web Monitoring',
      'Up to 3 Users',
      '5 Monitored Assets',
      'Real-Time Alerts',
      'Weekly Reports',
      'Basic API Access',
    ],
  },
  {
    name: 'Pro',
    description: 'Advanced threat intelligence and monitoring for growing teams.',
    monthlyPrice: 99,
    popular: true,
    features: [
      'Everything in Starter',
      'Up to 10 Users',
      '25 Monitored Assets',
      'Real-time Alerts (Email & SMS)',
      'Threat Intelligence Feed',
      'Advanced Reports & Analytics',
      'Full API Access',
      'Priority Support',
    ],
  },
  {
    name: 'Business',
    description: 'Comprehensive protection and visibility for organizations.',
    monthlyPrice: 249,
    features: [
      'Everything in Pro',
      'Up to 50 Users',
      '100 Monitored Assets',
      'Real-time Alerts (All Channels)',
      'Custom Intelligence Feeds',
      'Threat & Attack Surface Scans',
      'Custom Reports & Integrations',
      'Dedicated Account Manager',
      '24/7 Priority Support',
    ],
  },
  {
    name: 'Enterprise',
    description: 'Custom solutions with advanced security for large organizations.',
    monthlyPrice: null,
    features: [
      'Everything in Business',
      'Unlimited Users',
      'Unlimited Monitored Assets',
      'Custom Integrations',
      'On-Premise / Private Cloud',
      'SLA & Compliance Support',
      'Dedicated Threat Analyst',
      '24/7 Premium Support',
    ],
  },
];

const DEMO_STAT_TARGETS = {
  totalAlerts: 1248,
  highRiskAlerts: 142,
  monitoredAssets: 2430,
  resolvedAlerts: 1036,
};

const INTEGRATED_DATA_SOURCES = [
  {
    name: 'Have I Been Pwned',
    attribution: 'CC BY 4.0',
    href: 'https://haveibeenpwned.com',
  },
  {
    name: 'XposedOrNot',
    attribution: 'Public Breach API',
    href: 'https://xposedornot.com',
  },
  {
    name: 'Pwned Passwords',
    attribution: 'k-Anonymity Range (CC BY 4.0)',
    href: 'https://haveibeenpwned.com/Passwords',
  },
  {
    name: 'crt.sh',
    attribution: 'Certificate Transparency',
    href: 'https://crt.sh',
  },
  {
    name: 'psbdmp',
    attribution: 'Public Paste Index',
    href: 'https://psbdmp.ws',
  },
  {
    name: 'RDAP.org',
    attribution: 'Domain & IP Registry',
    href: 'https://rdap.org',
  },
];

export const LandingPage: React.FC = () => {
  const [annualBilling, setAnnualBilling] = useState(false);
  const landingRootRef = useRef<HTMLDivElement | null>(null);
  const heroVisualRef = useRef<HTMLDivElement | null>(null);
  const featuresSectionRef = useRef<HTMLElement | null>(null);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return document.visibilityState !== 'hidden';
  });
  const [isHeroVisualInView, setIsHeroVisualInView] = useState<boolean>(true);
  const [loopCycle, setLoopCycle] = useState<number>(0);
  const [featuresState, setFeaturesState] = useState<'pending' | 'visible'>('visible');
  const [featuresSettled, setFeaturesSettled] = useState<boolean>(false);
  const featuresRevealedRef = useRef<boolean>(false);

  const [demoCounts, setDemoCounts] = useState(() =>
    prefersReducedMotion
      ? DEMO_STAT_TARGETS
      : { totalAlerts: 0, highRiskAlerts: 0, monitoredAssets: 0, resolvedAlerts: 0 }
  );
  const countDoneRef = useRef<boolean>(false);

  const isHeroVisualActive = !prefersReducedMotion && isHeroVisualInView && isTabVisible;

  useEffect(() => {
    const root = landingRootRef.current;
    if (!root) return;

    const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-scroll-card]'));
    if (cards.length === 0) return;

    const settleTimers: number[] = [];

    const markVisible = (el: HTMLElement) => {
      if (el.getAttribute('data-scroll-card') === 'visible' && el.getAttribute('data-scroll-settled') === 'true') {
        return;
      }
      el.setAttribute('data-scroll-card', 'visible');
      const delayMs = parseInt(el.getAttribute('data-card-delay') || '0', 10) || 0;
      const timer = window.setTimeout(() => {
        el.setAttribute('data-scroll-settled', 'true');
      }, 650 + delayMs);
      settleTimers.push(timer);
    };

    if (prefersReducedMotion || typeof IntersectionObserver === 'undefined') {
      cards.forEach((card) => {
        card.setAttribute('data-scroll-card', 'visible');
        card.setAttribute('data-scroll-settled', 'true');
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            markVisible(entry.target as HTMLElement);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );

    cards.forEach((card) => {
      const rect = card.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.94) {
        markVisible(card);
      } else {
        card.setAttribute('data-scroll-card', 'hidden');
        card.setAttribute('data-scroll-settled', 'false');
        observer.observe(card);
      }
    });

    const onScrollFallback = () => {
      cards.forEach((card) => {
        if (
          card.getAttribute('data-scroll-card') === 'hidden' &&
          card.getBoundingClientRect().top < window.innerHeight * 0.96
        ) {
          markVisible(card);
          observer.unobserve(card);
        }
      });
    };
    window.addEventListener('scroll', onScrollFallback, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScrollFallback);
      settleTimers.forEach((t) => window.clearTimeout(t));
    };
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (featuresRevealedRef.current) return;
    const el = featuresSectionRef.current;

    if (prefersReducedMotion || typeof IntersectionObserver === 'undefined' || !el) {
      featuresRevealedRef.current = true;
      setFeaturesState('visible');
      setFeaturesSettled(true);
      return;
    }

    let settleTimer = 0;
    const revealOnce = () => {
      if (featuresRevealedRef.current) return;
      featuresRevealedRef.current = true;
      setFeaturesState('visible');
      settleTimer = window.setTimeout(() => {
        setFeaturesSettled(true);
      }, 1400);
    };

    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
      revealOnce();
      return () => {
        if (settleTimer) window.clearTimeout(settleTimer);
      };
    }

    setFeaturesState('pending');

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          revealOnce();
          observer.disconnect();
        }
      },
      { threshold: 0.08 }
    );
    observer.observe(el);

    const onScrollFallback = () => {
      if (!featuresRevealedRef.current && el.getBoundingClientRect().top < window.innerHeight * 0.95) {
        revealOnce();
        observer.disconnect();
      }
    };
    window.addEventListener('scroll', onScrollFallback, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScrollFallback);
      if (settleTimer) window.clearTimeout(settleTimer);
    };
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    setPrefersReducedMotion(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setIsTabVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    const el = heroVisualRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsHeroVisualInView(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) {
      countDoneRef.current = true;
      setDemoCounts(DEMO_STAT_TARGETS);
      return;
    }
    if (countDoneRef.current || !isHeroVisualActive) return;

    let rafId = 0;
    const durationMs = 1350;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDemoCounts({
        totalAlerts: Math.round(DEMO_STAT_TARGETS.totalAlerts * eased),
        highRiskAlerts: Math.round(DEMO_STAT_TARGETS.highRiskAlerts * eased),
        monitoredAssets: Math.round(DEMO_STAT_TARGETS.monitoredAssets * eased),
        resolvedAlerts: Math.round(DEMO_STAT_TARGETS.resolvedAlerts * eased),
      });
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        countDoneRef.current = true;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [prefersReducedMotion, isHeroVisualActive]);

  useEffect(() => {
    if (!isHeroVisualActive) return;
    const timer = window.setInterval(() => {
      setLoopCycle((prev) => prev + 1);
    }, 9000);
    return () => window.clearInterval(timer);
  }, [isHeroVisualActive]);

  return (
    <div ref={landingRootRef} className="landing-page relative overflow-hidden pb-20 bg-[#030712] text-white">
      {/* ------------------------------------------------------------- */}
      {/* 1. HERO SECTION                                               */}
      {/* ------------------------------------------------------------- */}
      <section className="landing-hero relative pt-10 sm:pt-16 pb-20 sm:pb-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-8 xl:gap-12">
            
            {/* Left Column: Hero Text & CTAs */}
            <div className="landing-copy space-y-6 sm:space-y-8 z-10">
              {/* Eyebrow Pill */}
              <div className="hero-fade-item hero-fade-delay-1 inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full border border-purple-500/30 bg-purple-950/20 text-purple-300 text-[11px] font-mono font-semibold tracking-wider uppercase">
                <Zap className="h-3.5 w-3.5 text-purple-400 fill-purple-400/20" />
                <span>AI-POWERED BREACH & LEAK INTELLIGENCE</span>
              </div>

              {/* Headline */}
              <h1 className="text-4xl sm:text-6xl xl:text-7xl font-extrabold tracking-tight text-white leading-[1.05]">
                <span className="inline-block hero-fade-item hero-fade-delay-2">See Threats.</span><br />
                <span className="inline-block hero-fade-item hero-fade-delay-3 text-transparent bg-clip-text bg-gradient-to-r from-violet-400 via-purple-400 to-fuchsia-400">Stop</span><br />
                <span className="inline-block hero-fade-item hero-fade-delay-3 text-transparent bg-clip-text bg-gradient-to-r from-violet-400 via-purple-400 to-fuchsia-400">Breaches.</span><br />
                <span className="inline-block hero-fade-item hero-fade-delay-4">Stay Secure.</span>
              </h1>

              {/* Subtitle */}
              <p className="hero-fade-item hero-fade-delay-5 text-slate-400 text-sm sm:text-base leading-relaxed max-w-lg">
                BreachRadar monitors the dark web, detects exposed data, and delivers real-time alerts so you can protect what matters most.
              </p>

              {/* CTA Action Buttons */}
              <div className="hero-fade-item hero-fade-delay-5 flex flex-wrap items-center gap-4 pt-1">
                <Link
                  to="/register"
                  className="px-6 py-3.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-lg shadow-purple-600/35 hover:shadow-purple-600/55 border border-purple-400/40 hover:-translate-y-0.5 transition-all duration-200 inline-flex items-center space-x-2"
                >
                  <span>Start 14-Day Free Trial</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <Link
                  to="/pricing"
                  className="px-6 py-3.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-200 bg-[#0c102a]/80 hover:bg-[#141b3d] border border-slate-700/60 hover:border-purple-500/40 hover:-translate-y-0.5 transition-all duration-200 inline-flex items-center"
                >
                  View Monitoring Plans
                </Link>
              </div>

              {/* Social Proof */}
              <div className="flex items-center space-x-3.5 pt-2">
                <div className="flex -space-x-2 overflow-hidden">
                  <span className="inline-block h-8 w-8 rounded-full ring-2 ring-[#030712] bg-gradient-to-tr from-amber-400 to-orange-500 text-[10px] font-bold text-black flex items-center justify-center">
                    JD
                  </span>
                  <span className="inline-block h-8 w-8 rounded-full ring-2 ring-[#030712] bg-gradient-to-tr from-cyan-400 to-blue-500 text-[10px] font-bold text-white flex items-center justify-center">
                    AK
                  </span>
                  <span className="inline-block h-8 w-8 rounded-full ring-2 ring-[#030712] bg-gradient-to-tr from-emerald-400 to-teal-500 text-[10px] font-bold text-black flex items-center justify-center">
                    SL
                  </span>
                  <span className="inline-block h-8 w-8 rounded-full ring-2 ring-[#030712] bg-gradient-to-tr from-purple-400 to-pink-500 text-[10px] font-bold text-white flex items-center justify-center">
                    MR
                  </span>
                </div>
                <div>
                  <div className="flex items-center text-amber-400 text-xs">
                    <span>★★★★★</span>
                    <span className="ml-1.5 font-bold text-white text-xs">4.9/5</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Trusted by 2,000+ security teams worldwide
                  </p>
                </div>
              </div>

              {/* 3 Value Cards matching Image 1 */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="flex items-center space-x-3 p-3 rounded-xl bg-[#0b0f26]/80 border border-purple-900/30">
                  <span className="w-8 h-8 rounded-lg bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                    <Check className="w-4 h-4 stroke-[2.5]" />
                  </span>
                  <div className="leading-tight">
                    <h4 className="text-xs font-bold text-white">No Credit Card</h4>
                    <p className="text-[10px] text-slate-400">Required</p>
                  </div>
                </div>

                <div className="flex items-center space-x-3 p-3 rounded-xl bg-[#0b0f26]/80 border border-purple-900/30">
                  <span className="w-8 h-8 rounded-lg bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                    <RotateCcw className="w-4 h-4 stroke-[2.5]" />
                  </span>
                  <div className="leading-tight">
                    <h4 className="text-xs font-bold text-white">Cancel Anytime,</h4>
                    <p className="text-[10px] text-slate-400">No Hassle</p>
                  </div>
                </div>

                <div className="flex items-center space-x-3 p-3 rounded-xl bg-[#0b0f26]/80 border border-purple-900/30">
                  <span className="w-8 h-8 rounded-lg bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                    <Sparkles className="w-4 h-4 stroke-[2.5]" />
                  </span>
                  <div className="leading-tight">
                    <h4 className="text-xs font-bold text-white">Full Access to</h4>
                    <p className="text-[10px] text-slate-400">All Features</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Interactive Dashboard Mockup + 3D Cyber Globe (Image 1) */}
            <div
              ref={heroVisualRef}
              data-anim-paused={!isHeroVisualActive ? 'true' : 'false'}
              className="landing-visual relative w-full lg:min-h-[580px] flex items-center justify-center"
            >
              {/* Background Cyber Globe Mesh & Nebula Glow */}
              <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-[340px] sm:w-[420px] h-[340px] sm:h-[420px] rounded-full pointer-events-none -z-10">
                {/* Nebula radial core */}
                <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-purple-600/20 via-indigo-600/20 to-blue-500/10 blur-3xl animate-pulse" />
                {/* Orbital wireframe rings */}
                <div className="hero-ring-pulse-1 absolute inset-4 rounded-full border border-purple-500/20 rotate-[25deg]" />
                <div className="hero-ring-pulse-2 absolute inset-10 rounded-full border border-indigo-500/25 -rotate-[35deg]" />
                <div className="hero-ring-pulse-3 absolute inset-20 rounded-full border border-cyan-500/20" />
                {/* Glowing coordinate nodes */}
                <div className="absolute top-12 left-20 w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_12px_#c084fc]" />
                <div className="absolute top-24 right-16 w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_12px_#38bdf8]" />
                <div className="absolute bottom-16 left-32 w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_12px_#34d399]" />
                {/* Globe Caption */}
                <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-900/90 border border-purple-500/30 text-[9px] font-mono text-purple-300 tracking-widest flex items-center space-x-1.5 shadow-lg">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                  <span>GLOBAL THREAT NETWORK</span>
                </div>
              </div>

              {/* Floating Notification 1: Domain Monitoring (Top Center/Left) */}
              <div className="hero-float-card-1 absolute -top-4 sm:-top-8 left-2 sm:left-6 z-20 flex items-center space-x-3 px-3.5 py-2.5 rounded-xl bg-[#090d24]/95 border border-purple-500/30 shadow-xl shadow-black/50 backdrop-blur-md">
                <span className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-[10px] text-slate-400 font-medium">Domain Monitoring</div>
                  <div className="text-xs font-bold text-white flex items-center space-x-1.5">
                    <span>acme.com</span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 font-semibold">
                      No Threats
                    </span>
                  </div>
                </div>
              </div>

              {/* Floating Notification 2: Dark Web Leak Detected (Top Right) */}
              <div className="hero-float-card-2 absolute -top-2 sm:-top-6 right-0 sm:right-2 z-20 flex items-center space-x-3 px-3.5 py-2.5 rounded-xl bg-[#090d24]/95 border border-red-500/30 shadow-xl shadow-black/50 backdrop-blur-md">
                <span className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-[10px] text-slate-400 font-medium">Dark Web Leak Detected</div>
                  <div className="text-xs font-bold text-white">john.doe@acme.com</div>
                  <div className="text-[9px] text-red-400 font-medium">Source: Dark Web</div>
                </div>
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 font-mono font-bold self-start ml-2">
                  NOW
                </span>
              </div>

              {/* Floating Notification 3: Exposed Credential (Right Middle) */}
              <div className="hero-float-card-3 absolute top-28 sm:top-24 -right-2 sm:-right-4 z-20 flex items-center space-x-3 px-3.5 py-2 rounded-xl bg-[#090d24]/95 border border-amber-500/30 shadow-xl shadow-black/50 backdrop-blur-md">
                <span className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
                  <LockKeyhole className="w-3.5 h-3.5" />
                </span>
                <div>
                  <div className="text-[10px] text-slate-400 font-medium">Exposed Credential</div>
                  <div className="text-xs font-bold text-amber-300">High Risk</div>
                </div>
                <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b] ml-1" />
              </div>

              {/* Central Mockup Window (Image 1 Cyber Dashboard) */}
              <div className="w-full mt-10 sm:mt-14 rounded-2xl bg-gradient-to-b from-[#0a0e28] to-[#060919] border border-purple-500/30 shadow-[0_20px_60px_rgba(0,0,0,0.8),0_0_40px_rgba(124,58,237,0.15)] overflow-hidden backdrop-blur-xl">
                <div className="flex flex-col sm:flex-row min-h-[380px]">
                  
                  {/* Mockup Left Mini Sidebar */}
                  <div className="hidden md:flex flex-col w-44 bg-[#050818] border-r border-slate-800/80 p-3.5 shrink-0 justify-between">
                    <div className="space-y-4">
                      {/* Logo in mockup */}
                      <div className="flex items-center space-x-2 px-1">
                        <span className="w-5 h-5 rounded-md bg-purple-600 flex items-center justify-center">
                          <Shield className="w-3 h-3 text-white" />
                        </span>
                        <span className="text-xs font-bold text-white">BreachRadar</span>
                      </div>

                      {/* Nav Links */}
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg bg-purple-600 text-white text-[11px] font-semibold shadow-sm">
                          <LayoutDashboard className="w-3.5 h-3.5" />
                          <span>Overview</span>
                        </div>
                        <div className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-slate-200 text-[11px] font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Threats & Alerts</span>
                        </div>
                        <div className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-slate-200 text-[11px] font-medium">
                          <Radar className="w-3.5 h-3.5" />
                          <span>Dark Web Monitor</span>
                        </div>
                        <div className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-slate-200 text-[11px] font-medium">
                          <Globe2 className="w-3.5 h-3.5" />
                          <span>Assets</span>
                        </div>
                        <div className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-slate-200 text-[11px] font-medium">
                          <FileText className="w-3.5 h-3.5" />
                          <span>Reports</span>
                        </div>
                        <div className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-slate-200 text-[11px] font-medium">
                          <Workflow className="w-3.5 h-3.5" />
                          <span>Integrations</span>
                        </div>
                        <div className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-slate-200 text-[11px] font-medium">
                          <Settings className="w-3.5 h-3.5" />
                          <span>Settings</span>
                        </div>
                      </div>
                    </div>

                    {/* User profile bottom */}
                    <div className="pt-3 border-t border-slate-800/60 flex items-center space-x-2 px-1">
                      <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-500 text-[9px] font-bold text-white flex items-center justify-center">
                        JD
                      </div>
                      <div className="leading-tight overflow-hidden">
                        <div className="text-[10px] font-bold text-white truncate">Jamie Davis</div>
                        <div className="text-[8px] text-slate-400">Super Admin</div>
                      </div>
                    </div>
                  </div>

                  {/* Mockup Main Content Area */}
                  <div className="flex-1 p-3.5 sm:p-5 flex flex-col justify-between space-y-4">
                    {/* Topbar inside preview */}
                    <div className="flex items-center justify-between pb-3 border-b border-slate-800/60 gap-2">
                      <div className="flex items-center space-x-3">
                        <h3 className="text-xs sm:text-sm font-bold text-white">Overview</h3>
                        <div className="hidden sm:flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-[#030612] border border-slate-800 text-[10px] text-slate-400 w-44">
                          <Search className="w-3 h-3 text-slate-500" />
                          <span>Search anything...</span>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 sm:space-x-3 text-[10px]">
                        <span className="flex items-center space-x-1 text-emerald-400 font-mono font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 hero-live-dot" />
                          <span>LIVE MONITORING</span>
                        </span>
                        <div className="flex items-center space-x-1 text-slate-300 font-medium bg-slate-900/80 px-2 py-0.5 rounded border border-slate-800">
                          <span>Super Admin</span>
                          <ChevronDown className="w-3 h-3 text-slate-400" />
                        </div>
                      </div>
                    </div>

                    {/* 4 Metric KPI Cards matching Image 1 */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
                      {/* Metric 1 */}
                      <div className="p-2.5 rounded-xl bg-[#090d22] border border-purple-900/25">
                        <div className="text-[9px] text-slate-400 font-medium">Total Alerts</div>
                        <div className="text-base sm:text-lg font-extrabold text-white mt-0.5 flex items-center justify-between">
                          <span className="tabular-nums">{demoCounts.totalAlerts.toLocaleString('en-US')}</span>
                          <span className="w-2 h-2 rounded-full bg-purple-500 shadow-[0_0_6px_#a855f7]" />
                        </div>
                        <div className="text-[9px] text-emerald-400 font-semibold mt-0.5">
                          +18% vs last 30 days
                        </div>
                      </div>

                      {/* Metric 2 */}
                      <div className="p-2.5 rounded-xl bg-[#090d22] border border-purple-900/25">
                        <div className="text-[9px] text-slate-400 font-medium">High-Risk Alerts</div>
                        <div className="text-base sm:text-lg font-extrabold text-white mt-0.5 flex items-center justify-between">
                          <span className="tabular-nums">{demoCounts.highRiskAlerts.toLocaleString('en-US')}</span>
                          <span className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_6px_#ef4444]" />
                        </div>
                        <div className="text-[9px] text-red-400 font-semibold mt-0.5">
                          +12% vs last 30 days
                        </div>
                      </div>

                      {/* Metric 3 */}
                      <div className="p-2.5 rounded-xl bg-[#090d22] border border-purple-900/25">
                        <div className="text-[9px] text-slate-400 font-medium">Monitored Assets</div>
                        <div className="text-base sm:text-lg font-extrabold text-white mt-0.5 flex items-center justify-between">
                          <span className="tabular-nums">{demoCounts.monitoredAssets.toLocaleString('en-US')}</span>
                          <span className="w-2 h-2 rounded-full bg-cyan-500 shadow-[0_0_6px_#06b6d4]" />
                        </div>
                        <div className="text-[9px] text-emerald-400 font-semibold mt-0.5">
                          +24% vs last 30 days
                        </div>
                      </div>

                      {/* Metric 4 */}
                      <div className="p-2.5 rounded-xl bg-[#090d22] border border-purple-900/25">
                        <div className="text-[9px] text-slate-400 font-medium">Resolved Alerts</div>
                        <div className="text-base sm:text-lg font-extrabold text-white mt-0.5 flex items-center justify-between">
                          <span className="tabular-nums">{demoCounts.resolvedAlerts.toLocaleString('en-US')}</span>
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
                        </div>
                        <div className="text-[9px] text-emerald-400 font-semibold mt-0.5">
                          +34% vs last 30 days
                        </div>
                      </div>
                    </div>

                    {/* Chart & Risk Sources Split matching Image 1 */}
                    <div
                      className={`grid grid-cols-1 md:grid-cols-12 gap-3 pt-1 ${
                        loopCycle % 2 === 0 ? 'cycle-a' : 'cycle-b'
                      }`}
                    >
                      {/* Left: Wave Chart (7 cols) */}
                      <div className="md:col-span-7 p-3 rounded-xl bg-[#080c1f] border border-purple-900/20 flex flex-col justify-between">
                        <div className="flex items-center justify-between pb-2">
                          <span className="text-[10px] font-bold text-slate-200">ALERT ACTIVITY</span>
                          <div className="flex items-center space-x-2 text-[8px] text-slate-400 font-medium">
                            <span className="flex items-center space-x-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                              <span>High</span>
                            </span>
                            <span className="flex items-center space-x-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                              <span>Medium</span>
                            </span>
                            <span className="flex items-center space-x-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              <span>Low</span>
                            </span>
                          </div>
                        </div>

                        {/* Glowing Multi-line Neon Wave SVG */}
                        <div className="relative w-full h-24 my-1">
                          <svg
                            viewBox="0 0 320 80"
                            className="w-full h-full overflow-visible"
                            preserveAspectRatio="none"
                          >
                            <defs>
                              <linearGradient id="purpleGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#a855f7" stopOpacity="0.3" />
                                <stop offset="100%" stopColor="#a855f7" stopOpacity="0" />
                              </linearGradient>
                            </defs>
                            {/* Gridlines */}
                            <line x1="0" y1="20" x2="320" y2="20" stroke="#1e293b" strokeDasharray="2 2" strokeWidth="0.8" />
                            <line x1="0" y1="45" x2="320" y2="45" stroke="#1e293b" strokeDasharray="2 2" strokeWidth="0.8" />
                            <line x1="0" y1="70" x2="320" y2="70" stroke="#1e293b" strokeDasharray="2 2" strokeWidth="0.8" />
                            
                            {/* Purple wave with gradient fill */}
                            <path
                              d="M 0 55 Q 30 40 60 48 T 120 30 T 180 50 T 240 22 T 320 15 L 320 80 L 0 80 Z"
                              fill="url(#purpleGrad)"
                              className="hero-graph-fill"
                            />
                            <path
                              d="M 0 55 Q 30 40 60 48 T 120 30 T 180 50 T 240 22 T 320 15"
                              fill="none"
                              stroke="#a855f7"
                              strokeWidth="2"
                              pathLength={1}
                              className="hero-graph-line hero-graph-line-1"
                            />
                            {/* Cyan wave */}
                            <path
                              d="M 0 65 Q 40 50 80 58 T 160 45 T 240 40 T 320 35"
                              fill="none"
                              stroke="#38bdf8"
                              strokeWidth="1.8"
                              pathLength={1}
                              className="hero-graph-line hero-graph-line-2"
                            />
                            {/* Green wave */}
                            <path
                              d="M 0 72 Q 40 65 90 68 T 170 60 T 250 52 T 320 48"
                              fill="none"
                              stroke="#34d399"
                              strokeWidth="1.5"
                              pathLength={1}
                              className="hero-graph-line hero-graph-line-3"
                            />
                          </svg>
                        </div>

                        <div className="flex items-center justify-between text-[8px] text-slate-500 font-mono pt-1">
                          <span>May 01</span>
                          <span>May 07</span>
                          <span>May 14</span>
                          <span>May 21</span>
                          <span>May 28</span>
                        </div>
                      </div>

                      {/* Right: Top Risk Sources (5 cols) */}
                      <div className="md:col-span-5 p-3 rounded-xl bg-[#080c1f] border border-purple-900/20 flex flex-col justify-between">
                        <div className="text-[10px] font-bold text-slate-200 pb-2">
                          TOP RISK SOURCES
                        </div>
                        <div className="space-y-2 text-[10px]">
                          <div className="hero-risk-row-1 flex items-center justify-between py-0.5">
                            <span className="flex items-center space-x-1.5 text-slate-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_6px_#ef4444]" />
                              <span>Dark Web</span>
                            </span>
                            <span className="font-bold text-white">142</span>
                          </div>
                          <div className="hero-risk-row-2 flex items-center justify-between py-0.5">
                            <span className="flex items-center space-x-1.5 text-slate-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-orange-400 shadow-[0_0_6px_#fb923c]" />
                              <span>Leaked Credentials</span>
                            </span>
                            <span className="font-bold text-white">98</span>
                          </div>
                          <div className="hero-risk-row-3 flex items-center justify-between py-0.5">
                            <span className="flex items-center space-x-1.5 text-slate-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]" />
                              <span>Malware &amp; Phishing</span>
                            </span>
                            <span className="font-bold text-white">76</span>
                          </div>
                          <div className="hero-risk-row-4 flex items-center justify-between py-0.5">
                            <span className="flex items-center space-x-1.5 text-slate-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_#38bdf8]" />
                              <span>Exposed Data</span>
                            </span>
                            <span className="font-bold text-white">52</span>
                          </div>
                        </div>
                        <div className="pt-2 text-[9px] text-purple-400 font-semibold text-right cursor-pointer hover:underline">
                          View all 24 sources →
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 1.5 PLATFORM DEMO SECTION (Text Left + Video Right)           */}
      {/* ------------------------------------------------------------- */}
      <section className="py-16 sm:py-24 border-t border-purple-950/40 bg-[#030712] relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Column: Walkthrough Copy & Highlights */}
            <div
              data-scroll-card="visible"
              data-card-delay="0"
              className="scroll-card-reveal lg:col-span-5 space-y-6"
            >
              <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-purple-500/30 bg-purple-950/25 text-purple-300 text-[11px] font-mono font-semibold tracking-wider uppercase">
                <Activity className="w-3.5 h-3.5 text-purple-400" />
                <span>PLATFORM DEMO</span>
              </div>

              <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
                Watch <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-400 via-purple-400 to-fuchsia-400">BreachRadar</span> in Action
              </h2>

              <p className="text-slate-400 text-sm sm:text-base leading-relaxed">
                See how teams search exposed emails, verify domain DNS security posture, and monitor encrypted watchlist assets from a single command center.
              </p>

              <ul className="space-y-3 text-xs sm:text-sm text-slate-300">
                <li className="flex items-start space-x-2.5">
                  <CheckCircle className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                  <span>Lookup breaches across Have I Been Pwned (CC BY 4.0) &amp; XposedOrNot</span>
                </li>
                <li className="flex items-start space-x-2.5">
                  <CheckCircle className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                  <span>Inspect domain SPF, DMARC, and DKIM posture alongside paste feeds</span>
                </li>
                <li className="flex items-start space-x-2.5">
                  <CheckCircle className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                  <span>Triage watchlist alerts, trigger Slack/HMAC webhooks &amp; export reports</span>
                </li>
              </ul>

              <div className="pt-2">
                <Link
                  to="/register"
                  className="px-5 py-3 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-lg shadow-purple-600/35 border border-purple-400/40 hover:-translate-y-0.5 transition-all duration-200 inline-flex items-center space-x-2"
                >
                  <span>Try BreachRadar Free</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            {/* Right Column: Demo Video Player */}
            <div
              data-scroll-card="visible"
              data-card-delay="100"
              className="scroll-card-reveal lg:col-span-7"
            >
              <div className="rounded-2xl bg-gradient-to-b from-[#0b0f2a] to-[#060818] border border-purple-500/35 shadow-[0_20px_60px_rgba(0,0,0,0.75),0_0_40px_rgba(124,58,237,0.16)] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-[#050818] border-b border-slate-800/80">
                  <div className="flex items-center space-x-2 text-[11px] font-mono text-slate-300">
                    <span className="w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_8px_#c084fc]" />
                    <span>BreachRadar Walkthrough</span>
                  </div>
                  <span className="text-[10px] font-mono text-purple-300/80 px-2 py-0.5 rounded bg-purple-950/60 border border-purple-500/25">
                    DEMO PREVIEW
                  </span>
                </div>
                <div className="p-2 sm:p-3 bg-[#030612]">
                  <video
                    src="/videos/breachradar-demo.mp4"
                    controls
                    muted
                    loop
                    playsInline
                    autoPlay={!prefersReducedMotion}
                    preload="metadata"
                    aria-label="BreachRadar platform demo video"
                    className="w-full h-auto rounded-xl bg-black block aspect-video object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 2. BREACH DATA SOURCES                                        */}
      {/* ------------------------------------------------------------- */}
      <section className="py-12 border-y border-purple-950/40 bg-[#02050f]/60 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <p className="text-[11px] font-mono font-bold text-purple-400/90 tracking-widest uppercase">
            BREACH DATA SOURCES
          </p>

          <div className="sources-marquee" role="region" aria-label="Integrated breach data sources">
            <div className="sources-marquee-track">
              <div className="sources-marquee-primary flex shrink-0 items-center gap-8 sm:gap-14 md:gap-16 pr-8 sm:pr-14 md:pr-16">
                {INTEGRATED_DATA_SOURCES.map((source) => (
                  <a
                    key={source.name}
                    href={source.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-baseline space-x-2 text-slate-300 hover:text-white transition-colors whitespace-nowrap focus:outline-none focus-visible:text-white"
                  >
                    <span className="font-bold text-base tracking-tight">{source.name}</span>
                    <span className="text-[11px] font-mono text-slate-400">{source.attribution}</span>
                  </a>
                ))}
              </div>

              <div
                className="sources-marquee-duplicate flex shrink-0 items-center gap-8 sm:gap-14 md:gap-16 pr-8 sm:pr-14 md:pr-16"
                aria-hidden="true"
              >
                {INTEGRATED_DATA_SOURCES.map((source) => (
                  <a
                    key={`dup-${source.name}`}
                    href={source.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={-1}
                    className="inline-flex items-baseline space-x-2 text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                  >
                    <span className="font-bold text-base tracking-tight">{source.name}</span>
                    <span className="text-[11px] font-mono text-slate-400">{source.attribution}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 3. POWERFUL FEATURES (Image 1)                                */}
      {/* ------------------------------------------------------------- */}
      <section
        ref={featuresSectionRef}
        data-features-state={featuresState}
        data-features-settled={featuresSettled ? 'true' : 'false'}
        className="features-section py-20 sm:py-28 relative"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {/* Header */}
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <p className="features-reveal features-delay-0 text-[11px] font-mono font-bold text-purple-400 uppercase tracking-widest">
              POWERFUL FEATURES. REAL PROTECTION.
            </p>
            <h2 className="features-reveal features-delay-1 text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight">
              Everything You Need to Stay Ahead
            </h2>
          </div>

          {/* 6 Cards Grid matching Image 1 */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Feature 1 */}
            <div data-scroll-card="visible" data-card-delay="0" className="scroll-card-reveal feature-card group relative p-7 rounded-2xl bg-gradient-to-b from-[#0b0f2a] to-[#060818] border border-purple-900/30 shadow-xl flex flex-col justify-between">
              <div className="space-y-4">
                <div className="feature-card-icon w-12 h-12 rounded-xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 group-hover:border-purple-400">
                  <Radar className="feature-icon-radar w-6 h-6 stroke-[1.8]" />
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors">
                  Dark Web Monitoring
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Continuously scan dark web forums, pastebin, and leak sites for your exposed data.
                </p>
              </div>
              <div className="pt-6">
                <Link
                  to="/dark-web"
                  className="text-xs font-mono font-bold text-purple-400 group-hover:text-purple-300 inline-flex items-center space-x-1"
                >
                  <span>LEARN MORE</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-200" />
                </Link>
              </div>
            </div>

            {/* Feature 2 */}
            <div data-scroll-card="visible" data-card-delay="100" className="scroll-card-reveal feature-card group relative p-7 rounded-2xl bg-gradient-to-b from-[#0b0f2a] to-[#060818] border border-purple-900/30 shadow-xl flex flex-col justify-between">
              <div className="space-y-4">
                <div className="feature-card-icon w-12 h-12 rounded-xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 group-hover:border-purple-400">
                  <BellRing className="feature-icon-bell w-6 h-6 stroke-[1.8]" />
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors">
                  Real-Time Alerts
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Get instant notifications for leaked credentials, threats, IPs, and sensitive data.
                </p>
              </div>
              <div className="pt-6">
                <Link
                  to="/alerts"
                  className="text-xs font-mono font-bold text-purple-400 group-hover:text-purple-300 inline-flex items-center space-x-1"
                >
                  <span>LEARN MORE</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-200" />
                </Link>
              </div>
            </div>

            {/* Feature 3 */}
            <div data-scroll-card="visible" data-card-delay="200" className="scroll-card-reveal feature-card group relative p-7 rounded-2xl bg-gradient-to-b from-[#0b0f2a] to-[#060818] border border-purple-900/30 shadow-xl flex flex-col justify-between">
              <div className="space-y-4">
                <div className="feature-card-icon feature-icon-glow w-12 h-12 rounded-xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 group-hover:border-purple-400">
                  <BrainCircuit className="w-6 h-6 stroke-[1.8]" />
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors">
                  AI-Powered Intelligence
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Advanced ML models prioritize threats, reduce false positives, and predict risks.
                </p>
              </div>
              <div className="pt-6">
                <Link
                  to="/features"
                  className="text-xs font-mono font-bold text-purple-400 group-hover:text-purple-300 inline-flex items-center space-x-1"
                >
                  <span>LEARN MORE</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-200" />
                </Link>
              </div>
            </div>

            {/* Feature 4 */}
            <div data-scroll-card="visible" data-card-delay="0" className="scroll-card-reveal feature-card group relative p-7 rounded-2xl bg-gradient-to-b from-[#0b0f2a] to-[#060818] border border-purple-900/30 shadow-xl flex flex-col justify-between">
              <div className="space-y-4">
                <div className="feature-card-icon feature-icon-glow feature-icon-glow-2 w-12 h-12 rounded-xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 group-hover:border-purple-400">
                  <TrendingUp className="w-6 h-6 stroke-[1.8]" />
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors">
                  Actionable Insights
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Detailed reports and risk scoring to help your team take action faster and smarter.
                </p>
              </div>
              <div className="pt-6">
                <Link
                  to="/reports"
                  className="text-xs font-mono font-bold text-purple-400 group-hover:text-purple-300 inline-flex items-center space-x-1"
                >
                  <span>LEARN MORE</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-200" />
                </Link>
              </div>
            </div>

            {/* Feature 5 */}
            <div data-scroll-card="visible" data-card-delay="100" className="scroll-card-reveal feature-card group relative p-7 rounded-2xl bg-gradient-to-b from-[#0b0f2a] to-[#060818] border border-purple-900/30 shadow-xl flex flex-col justify-between">
              <div className="space-y-4">
                <div className="feature-card-icon feature-icon-glow feature-icon-glow-3 w-12 h-12 rounded-xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 group-hover:border-purple-400">
                  <Server className="w-6 h-6 stroke-[1.8]" />
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors">
                  Asset Monitoring
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Monitor domains, IPs, emails, and digital assets across your attack surface.
                </p>
              </div>
              <div className="pt-6">
                <Link
                  to="/monitoring"
                  className="text-xs font-mono font-bold text-purple-400 group-hover:text-purple-300 inline-flex items-center space-x-1"
                >
                  <span>LEARN MORE</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-200" />
                </Link>
              </div>
            </div>

            {/* Feature 6 */}
            <div data-scroll-card="visible" data-card-delay="200" className="scroll-card-reveal feature-card group relative p-7 rounded-2xl bg-gradient-to-b from-[#0b0f2a] to-[#060818] border border-purple-900/30 shadow-xl flex flex-col justify-between">
              <div className="space-y-4">
                <div className="feature-card-icon feature-icon-glow feature-icon-glow-4 w-12 h-12 rounded-xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center text-purple-400 group-hover:border-purple-400">
                  <Workflow className="w-6 h-6 stroke-[1.8]" />
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors">
                  Seamless Integration
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Integrate with your security stack and automate your incident response.
                </p>
              </div>
              <div className="pt-6">
                <Link
                  to="/integrations"
                  className="text-xs font-mono font-bold text-purple-400 group-hover:text-purple-300 inline-flex items-center space-x-1"
                >
                  <span>LEARN MORE</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-200" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 4. PRICING SECTION (Image 2)                                  */}
      {/* ------------------------------------------------------------- */}
      <section className="py-20 sm:py-28 relative" id="pricing">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {/* Header */}
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <p className="text-[11px] font-mono font-bold text-purple-400 uppercase tracking-widest">
              TRANSPARENT PRICING
            </p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight">
              Choose the Right Plan.<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-400 via-purple-400 to-fuchsia-400">
                Stay Protected, Always.
              </span>
            </h2>
            <p className="text-slate-400 text-xs sm:text-sm">
              Flexible threat intelligence and breach monitoring plans for individuals, teams, and enterprise.
            </p>

            {/* Toggle */}
            <div className="inline-flex items-center space-x-3 pt-3">
              <span className={`text-xs ${!annualBilling ? 'text-white font-bold' : 'text-slate-400'}`}>
                Bill Monthly
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={annualBilling}
                onClick={() => setAnnualBilling(!annualBilling)}
                className={`relative w-11 h-6 rounded-full transition-colors focus:outline-none p-0.5 ${
                  annualBilling ? 'bg-purple-600' : 'bg-slate-800 border border-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                    annualBilling ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
              <span className={`text-xs ${annualBilling ? 'text-white font-bold' : 'text-slate-400'}`}>
                Bill Annually
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
                SAVE 20%
              </span>
            </div>
          </div>

          {/* 4 Cards Grid matching Image 2 */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
            {landingPlans.map((plan, index) => {
              const price =
                plan.monthlyPrice === null
                  ? null
                  : annualBilling
                  ? Math.round(plan.monthlyPrice * 0.8)
                  : plan.monthlyPrice;

              return (
                <div
                  key={plan.name}
                  data-scroll-card="visible"
                  data-card-delay={String((index % 4) * 100)}
                  className={`scroll-card-reveal relative rounded-2xl p-6 sm:p-7 flex flex-col justify-between transition-all duration-300 ${
                    plan.popular
                      ? 'pricing-popular-card bg-gradient-to-b from-[#131038] to-[#080c20] border-2 border-purple-500 shadow-[0_0_35px_rgba(147,51,234,0.25)] hover:shadow-[0_0_45px_rgba(147,51,234,0.35)] -translate-y-1'
                      : 'bg-gradient-to-b from-[#0a0e28] to-[#050819] border border-purple-900/30 hover:border-purple-500/40 shadow-xl'
                  }`}
                >
                  {/* Popular Badge */}
                  {plan.popular && (
                    <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-gradient-to-r from-violet-600 to-purple-600 text-white text-[9px] font-mono font-bold tracking-wider uppercase shadow-lg shadow-purple-600/40">
                      MOST POPULAR
                    </div>
                  )}

                  <div className="space-y-4">
                    <div>
                      <h3 className="text-xl font-bold text-white">{plan.name}</h3>
                      <p className="text-xs text-slate-400 mt-1.5 leading-relaxed min-h-[36px]">
                        {plan.description}
                      </p>
                    </div>

                    {/* Price */}
                    <div className="py-2 border-y border-purple-900/20">
                      <div className="flex items-baseline space-x-1">
                        <span className="text-3xl sm:text-4xl font-extrabold text-white">
                          {price === null ? 'Custom' : `$${price}`}
                        </span>
                        {price !== null && (
                          <span className="text-xs text-slate-400 font-medium">/month</span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {price === null
                          ? "Tailored to your organization's scale"
                          : annualBilling
                          ? 'Billed annually (save 20%)'
                          : 'Billed monthly'}
                      </p>
                    </div>

                    {/* CTA Button */}
                    <Link
                      to={plan.name === 'Enterprise' ? '/contact' : '/register'}
                      className={`w-full py-3 rounded-xl text-xs font-bold text-center transition-all block ${
                        plan.popular
                          ? 'bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-lg shadow-purple-600/35 border border-purple-400/40'
                          : 'bg-[#0f1435] hover:bg-[#182154] text-slate-200 border border-slate-700/60 hover:border-purple-500/40'
                      }`}
                    >
                      {plan.name === 'Enterprise' ? 'Contact Sales →' : 'Start 14-Day Free Trial'}
                    </Link>

                    {/* Feature list */}
                    <ul className="space-y-2.5 pt-2 text-xs text-slate-300">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-start space-x-2.5">
                          <span className="w-4 h-4 rounded-full bg-purple-950/80 border border-purple-500/40 text-purple-400 flex items-center justify-center shrink-0 mt-0.5">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                          <span className="leading-snug">{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4 Guarantees / Proof Points Row matching Image 2 */}
          <div data-scroll-card="visible" data-card-delay="0" className="scroll-card-reveal grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-5 rounded-2xl bg-[#080c20]/80 border border-purple-900/30">
            <div className="flex items-center space-x-3.5 p-2">
              <span className="w-10 h-10 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0 shadow-md">
                <Sparkles className="w-5 h-5 stroke-[1.8]" />
              </span>
              <div>
                <h4 className="text-xs font-bold text-white">14-Day Free Trial</h4>
                <p className="text-[11px] text-slate-400">No credit card required</p>
              </div>
            </div>

            <div className="flex items-center space-x-3.5 p-2">
              <span className="w-10 h-10 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0 shadow-md">
                <RotateCcw className="w-5 h-5 stroke-[1.8]" />
              </span>
              <div>
                <h4 className="text-xs font-bold text-white">Cancel Anytime</h4>
                <p className="text-[11px] text-slate-400">No contract required</p>
              </div>
            </div>

            <div className="flex items-center space-x-3.5 p-2">
              <span className="w-10 h-10 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0 shadow-md">
                <CheckCircle className="w-5 h-5 stroke-[1.8]" />
              </span>
              <div>
                <h4 className="text-xs font-bold text-white">All Plans Include</h4>
                <p className="text-[11px] text-slate-400">99.9% uptime SLA</p>
              </div>
            </div>

            <div className="flex items-center space-x-3.5 p-2">
              <span className="w-10 h-10 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0 shadow-md">
                <Shield className="w-5 h-5 stroke-[1.8]" />
              </span>
              <div>
                <h4 className="text-xs font-bold text-white">Data Security</h4>
                <p className="text-[11px] text-slate-400">Enterprise-grade protection</p>
              </div>
            </div>
          </div>

          {/* 6 Platform Metrics Row matching Image 2 */}
          <div data-scroll-card="visible" data-card-delay="100" className="scroll-card-reveal grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 p-5 rounded-2xl bg-[#080c20]/90 border border-purple-900/30">
            <div className="flex items-center space-x-3 p-2">
              <span className="w-9 h-9 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0">
                <Server className="w-4 h-4" />
              </span>
              <div>
                <div className="text-lg font-extrabold text-white">150M+</div>
                <div className="text-[10px] text-slate-400 leading-tight">Data Points Monitored</div>
              </div>
            </div>

            <div className="flex items-center space-x-3 p-2">
              <span className="w-9 h-9 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0">
                <Radar className="w-4 h-4" />
              </span>
              <div>
                <div className="text-lg font-extrabold text-white">500K+</div>
                <div className="text-[10px] text-slate-400 leading-tight">Threat Sources Scanned</div>
              </div>
            </div>

            <div className="flex items-center space-x-3 p-2">
              <span className="w-9 h-9 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0">
                <CheckCircle className="w-4 h-4" />
              </span>
              <div>
                <div className="text-lg font-extrabold text-white">99.9%</div>
                <div className="text-[10px] text-slate-400 leading-tight">Uptime Guarantee</div>
              </div>
            </div>

            <div className="flex items-center space-x-3 p-2">
              <span className="w-9 h-9 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" />
              </span>
              <div>
                <div className="text-lg font-extrabold text-white">1.2B+</div>
                <div className="text-[10px] text-slate-400 leading-tight">Breached Records</div>
              </div>
            </div>

            <div className="flex items-center space-x-3 p-2">
              <span className="w-9 h-9 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </span>
              <div>
                <div className="text-lg font-extrabold text-white">10K+</div>
                <div className="text-[10px] text-slate-400 leading-tight">Protected Users</div>
              </div>
            </div>

            <div className="flex items-center space-x-3 p-2">
              <span className="w-9 h-9 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0">
                <Clock3 className="w-4 h-4" />
              </span>
              <div>
                <div className="text-lg font-extrabold text-white">24/7</div>
                <div className="text-[10px] text-slate-400 leading-tight">Real-time Threat Alerts</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- */}
      {/* 5. CLOSING CTA BANNER (Image 2)                               */}
      {/* ------------------------------------------------------------- */}
      <section className="py-12 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div data-scroll-card="visible" data-card-delay="0" className="scroll-card-reveal relative rounded-3xl p-8 sm:p-12 lg:p-14 bg-gradient-to-r from-[#140e38] via-[#0f1133] to-[#120e36] border border-purple-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.6),0_0_40px_rgba(147,51,234,0.15)] overflow-hidden">
            {/* Ambient Purple Glow */}
            <div className="absolute top-0 right-0 w-[450px] h-[450px] bg-purple-600/15 blur-[120px] rounded-full pointer-events-none" />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              {/* Left Column: Heading & CTAs (7 cols) */}
              <div className="lg:col-span-7 space-y-6">
                <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-purple-500/30 bg-purple-950/30 text-purple-300 text-[10px] font-mono font-semibold tracking-wider uppercase">
                  <span>TAKE CONTROL OF YOUR DIGITAL RISK</span>
                </div>

                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight leading-tight">
                  Ready to Protect Your<br className="hidden sm:block" /> Organization?
                </h2>

                <p className="text-xs sm:text-sm text-slate-300 max-w-lg leading-relaxed">
                  Join thousands of organizations using BreachRadar to detect breaches, monitor leaks, and secure their digital presence.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <Link
                    to="/register"
                    className="px-6 py-3.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-lg shadow-purple-600/40 border border-purple-400/40 hover:-translate-y-0.5 transition-all inline-flex items-center space-x-2"
                  >
                    <span>Start 14-Day Free Trial</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>

                  <Link
                    to="/pricing"
                    className="px-6 py-3.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-200 bg-[#0d1233]/80 hover:bg-[#161e4d] border border-slate-700/60 hover:border-purple-500/40 hover:-translate-y-0.5 transition-all"
                  >
                    View Monitoring Plans
                  </Link>
                </div>
              </div>

              {/* Right Column: Checklist & Glowing Cyber Shield (5 cols) */}
              <div className="lg:col-span-5 flex flex-col sm:flex-row items-center justify-between lg:justify-end gap-8">
                {/* 4 Checks list */}
                <ul className="space-y-3.5 text-xs text-slate-200">
                  <li className="flex items-center space-x-2.5">
                    <CheckCircle className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>14-Day Free Trial</span>
                  </li>
                  <li className="flex items-center space-x-2.5">
                    <CheckCircle className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>Full Access to All Features</span>
                  </li>
                  <li className="flex items-center space-x-2.5">
                    <CheckCircle className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>No Credit Card Required</span>
                  </li>
                  <li className="flex items-center space-x-2.5">
                    <CheckCircle className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>Cancel Anytime</span>
                  </li>
                </ul>

                {/* Cyber Shield Radar Graphic matching Image 2 */}
                <div className="relative w-36 h-36 flex items-center justify-center shrink-0">
                  {/* Concentric scan rings */}
                  <div className="absolute inset-0 rounded-full border border-purple-500/30 animate-ping opacity-30" />
                  <div className="absolute inset-2 rounded-full border border-purple-500/40" />
                  <div className="absolute inset-6 rounded-full border border-indigo-500/50" />
                  <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-purple-700 via-violet-600 to-indigo-500 flex items-center justify-center shadow-[0_0_30px_#9333ea] border border-purple-300/40 transform rotate-45">
                    <Shield className="w-9 h-9 text-white transform -rotate-45" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
