import React, { FormEvent } from 'react';
import lucide from 'lucide-react';
import { useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout';
import { DashboardLayout } from '../layouts/DashboardLayout';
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
const mission = [
  { no: '01', title: 'Detect', text: 'Continuously watch breaches, leaks and dark web sources for your emails and domains.' },
  { no: '02', title: 'Understand', text: 'See what was exposed, where it came from and how serious it is, in plain language.' },
  { no: '03', title: 'Respond', text: 'Get timely alerts and clear next steps so you can contain a breach quickly.' },
];

// Chhote labels (OUR MISSION, WHAT WE DO ...) ke liye ek hi style
const eyebrow = 'text-[11px] font-mono font-bold uppercase tracking-widest text-accent-purple';
import { useAuth } from '../context/AuthContext';
export const AboutPage: React.FC = () => {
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
     
    <>
       <div className="max-w-7x1 mx-auto px-4  sm:px-6 lg:px-8 "> 
         <section className="py-20 lg:py-24 flex flex-col lg:flex-row items-center gap-14  "> 
        
           <div className="flex-1 space-y-6">
             <span className="inline-block px-3 py-1.5 rounded-full bg-purple-600/10 border border-purple-500/30 text-purple-400 text-xs font-mono font-bold uppercase tracking-wider">
                 About BreachRadar
              </span>
              <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05]">See Your Exposure before  attakers do.</h1>
              <h1>BreachRadar is an AI-powered threat intelligence platform that helps organizations detect exposed credentials, monitor dark
                 web mentions, and mitigate breaches. </h1>
              <div className="flex flex-wrap gap-4">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 border border-purple-400/40 shadow-lg shadow-purple-600/30"
               >
                Get Started <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold text-white via-purple-600 to-indigo-600 border border-purple-400/40 shadow-lg shadow-purple-600/30 bg-[rgba(13,18,39,0.82)]"
               >
                View Pricing
              </Link>
              </div>
             
          </div>
       
           <div className="w-full max-w-[450px] shrink-0" aria-hidden ="true">
             <svg viewBox="0 0 400 400" className="w-full h-auto">
    <defs>
      <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#7c35ff" stopOpacity="0.35" />
        <stop offset="100%" stopColor="#7c35ff" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="radarSweep" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.55" />
        <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
      </linearGradient>
    </defs>

    {/* peeche ki glow */}
    <circle cx="200" cy="200" r="195" fill="url(#radarGlow)" />

    {/* 3 rings */}
    <circle cx="200" cy="200" r="60" fill="none" stroke="rgba(143,103,255,0.35)" />
    <circle cx="200" cy="200" r="120" fill="none" stroke="rgba(143,103,255,0.28)" />
    <circle cx="200" cy="200" r="180" fill="none" stroke="rgba(143,103,255,0.22)" />

    {/* cross */}
    <line x1="20" y1="200" x2="380" y2="200" stroke="rgba(143,103,255,0.2)" />
    <line x1="200" y1="20" x2="200" y2="380" stroke="rgba(143,103,255,0.2)" />

    {/* sweep */}
    <path d="M200 200 L380 200 A180 180 0 0 0 327 73 Z" fill="url(#radarSweep)" />
    <line x1="200" y1="200" x2="380" y2="200" stroke="#c4b5fd" strokeWidth="2" />

    {/* dots */}
    <circle cx="200" cy="200" r="6" fill="#45d7ff" />
    <circle cx="285" cy="130" r="6" fill="#ff3b5f" />
    <circle cx="285" cy="130" r="14" fill="none" stroke="#ff3b5f" strokeOpacity="0.5" />
    <circle cx="130" cy="265" r="5" fill="#45d7ff" />
    <circle cx="250" cy="300" r="5" fill="#11d486" />
    <circle cx="110" cy="140" r="4" fill="#f59e0b" />
  </svg>
           </div>
         </section>

         <section className="pb-20 flex flex-col lg:flex-row gap-12 items-start">
           <div className="flex-1 space-y-6">
             <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-accent-purple">OUR MISSION</span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">Make breach intelligence clear, fast and actionable.</h2>
                 <p className="text-base text-muted leading-relaxed">Leaked credentials and dark web chatter only matter if someone sees them in time. We turn scattered exposure signals into clear alerts 
                   your team can act on, so you spend less time searching and more time fixing.
                </p>
            </div>
            
             <div className="flex-1 grid gap-5 sm:grid-cols-3">
               {mission.map((item) => (
              <div key={item.no} className="panel-card p-6 space-y-3">
                <span className="text-xs font-mono font-bold text-accent-cyan">{item.no}</span>
                <h3 className="text-lg font-bold">{item.title}</h3>
                <p className="text-sm text-muted leading-relaxed">{item.text}</p>
              </div>
            ))}
             </div>

         </section>

         <section className="pb-20 flex flex-col lg:flex-row gap-12 items-start" >
          <div className="flex flex-row lg:flex-col gap-4 lg:gap-0 items-center lg:items-start flex-1">
            <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-accent-purple">what we do</span>
            <h2>One platform for your exposure</h2>
            <p>From the dark web to your own domains, BreachRadar keeps watch so you do not have to.</p>
          </div>
         
          
            
         </section>
       </div>

    </>
  );
};