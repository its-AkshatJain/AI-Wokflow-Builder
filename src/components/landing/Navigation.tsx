'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { SignedIn, SignedOut, SignInButton, UserButton } from "@clerk/nextjs"
import { Sun, Moon } from 'lucide-react'

interface NavigationProps {
  scrollY: number
}

export default function Navigation({ scrollY }: NavigationProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)

  const navItems = [
    { label: 'COLLECTIVE', href: '#' },
    { label: 'ENTERPRISE', href: '#' },
    { label: 'PRICING', href: '#' },
    { label: 'REQUEST A DEMO', href: '#' },
  ]

  // Close mobile menu when clicking outside or on a link
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (isMobileMenuOpen && !target.closest('nav')) {
        setIsMobileMenuOpen(false)
      }
    }

    if (isMobileMenuOpen) {
      document.addEventListener('click', handleClickOutside)
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }

    return () => {
      document.removeEventListener('click', handleClickOutside)
      document.body.style.overflow = ''
    }
  }, [isMobileMenuOpen])

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen(!isMobileMenuOpen)
  }

  return (
    <>
      <nav
        className={`fixed left-0 right-0 z-50 transition-all duration-300 ${
          scrollY > 20
            ? 'top-4 mx-4 sm:mx-6 md:mx-8 lg:mx-auto max-w-7xl rounded-2xl bg-bg-secondary/80 backdrop-blur-xl border border-border shadow-lg'
            : 'top-0 bg-transparent border-transparent'
        }`}
      >
        <div className="mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
          {/* Logo Section */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 bg-text-primary rounded-lg flex items-center justify-center flex-shrink-0 shadow-sm">
              <span className="text-bg-primary text-sm font-bold font-display">X</span>
            </div>
            <span className="text-lg font-bold tracking-tight font-display whitespace-nowrap text-text-primary">
              WorkflowX
            </span>
          </div>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex items-center gap-1">
            {navItems.map((item, index) => (
              <Link
                key={index}
                href={item.href}
                className="px-4 py-2 text-xs font-semibold transition-all duration-200 tracking-wide text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-xl"
              >
                {item.label}
              </Link>
            ))}
            
            <div className="w-px h-4 bg-border mx-4" />

            <SignedOut>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const { toggleTheme } = require('@src/components/providers/ThemeProvider');
                    toggleTheme();
                    // Force a re-render if needed, though data-attribute should handle most things
                    window.dispatchEvent(new Event('storage')); 
                  }}
                  className="p-2 text-text-secondary hover:text-text-primary transition-colors rounded-xl hover:bg-bg-tertiary"
                  aria-label="Toggle theme"
                >
                  <Sun className="w-4 h-4 hidden [html[data-theme='dark']_&]:block" />
                  <Moon className="w-4 h-4 block [html[data-theme='dark']_&]:hidden" />
                </button>

                <SignInButton mode="modal">
                  <button className="px-4 py-2 text-xs font-semibold text-text-secondary hover:text-text-primary transition-colors">
                    SIGN IN
                  </button>
                </SignInButton>
                <SignInButton mode="modal">
                  <button
                    className="px-5 py-2.5 bg-text-primary text-bg-primary font-bold rounded-xl transition-all duration-300 hover:scale-[1.02] shadow-sm"
                  >
                    START NOW
                  </button>
                </SignInButton>
              </div>
            </SignedOut>

            <SignedIn>
              <div className="flex items-center gap-4">
                <button
                  onClick={() => {
                    const { toggleTheme } = require('@src/components/providers/ThemeProvider');
                    toggleTheme();
                    window.dispatchEvent(new Event('storage'));
                  }}
                  className="p-2 text-text-secondary hover:text-text-primary transition-colors rounded-xl hover:bg-bg-tertiary"
                  aria-label="Toggle theme"
                >
                  <Sun className="w-4 h-4 hidden [html[data-theme='dark']_&]:block" />
                  <Moon className="w-4 h-4 block [html[data-theme='dark']_&]:hidden" />
                </button>

                <Link
                  href="/workflow"
                  className="px-5 py-2.5 bg-text-primary text-bg-primary font-bold rounded-xl transition-all duration-300 hover:scale-[1.02] shadow-sm"
                >
                  OPEN BUILDER
                </Link>
                <UserButton afterSignOutUrl="/" />
              </div>
            </SignedIn>
          </div>

          {/* Mobile: Hamburger and User Actions */}
          <div className="flex lg:hidden items-center gap-3">
            <SignedIn>
              <UserButton afterSignOutUrl="/" />
            </SignedIn>
            <button
              onClick={toggleMobileMenu}
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-bg-tertiary text-text-primary border border-border"
              aria-label="Toggle menu"
            >
              <div className="w-5 h-4 flex flex-col justify-between">
                <span
                  className={`block h-0.5 w-full bg-current transition-all duration-300 ${
                    isMobileMenuOpen ? 'rotate-45 translate-y-2' : ''
                  }`}
                />
                <span
                  className={`block h-0.5 w-full bg-current transition-all duration-300 ${
                    isMobileMenuOpen ? 'opacity-0' : ''
                  }`}
                />
                <span
                  className={`block h-0.5 w-full bg-current transition-all duration-300 ${
                    isMobileMenuOpen ? '-rotate-45 -translate-y-2' : ''
                  }`}
                />
              </div>
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile Menu Overlay */}
      <div
        className={`fixed inset-0 z-40 transition-opacity duration-300 ${
          isMobileMenuOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
        style={{ marginTop: '0px' }}
      >
        <div
          className={`absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${
            isMobileMenuOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setIsMobileMenuOpen(false)}
        />
        <div
          className={`absolute top-0 right-0 bottom-0 w-[280px] bg-bg-secondary border-l border-border transition-transform duration-300 ${
            isMobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="flex flex-col h-full p-6">
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-text-primary rounded-lg flex items-center justify-center">
                  <span className="text-bg-primary text-sm font-bold font-display">X</span>
                </div>
                <span className="text-lg font-bold text-text-primary font-display">WorkflowX</span>
              </div>
              <button
                onClick={() => {
                  const { toggleTheme } = require('@src/components/providers/ThemeProvider');
                  toggleTheme();
                  window.dispatchEvent(new Event('storage'));
                }}
                className="p-2 text-text-secondary hover:text-text-primary transition-colors rounded-xl hover:bg-bg-tertiary"
                aria-label="Toggle theme"
              >
                <Sun className="w-4 h-4 hidden [html[data-theme='dark']_&]:block" />
                <Moon className="w-4 h-4 block [html[data-theme='dark']_&]:hidden" />
              </button>
            </div>

            <div className="space-y-4">
              {navItems.map((item, index) => (
                <Link
                  key={index}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="block text-sm font-semibold tracking-wide text-text-secondary hover:text-text-primary transition-colors"
                >
                  {item.label}
                </Link>
              ))}
              
              <div className="pt-4 mt-4 border-t border-border">
                <SignedOut>
                  <SignInButton mode="modal">
                    <button className="block w-full text-left py-3 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors">
                      SIGN IN
                    </button>
                  </SignInButton>
                  <SignInButton mode="modal">
                    <button
                      className="block w-full py-3 bg-text-primary text-bg-primary text-center font-bold rounded-xl mt-2"
                    >
                      START NOW
                    </button>
                  </SignInButton>
                </SignedOut>

                <SignedIn>
                  <Link
                    href="/workflow"
                    className="block w-full py-3 bg-text-primary text-bg-primary text-center font-bold rounded-xl mt-2"
                  >
                    OPEN BUILDER
                  </Link>
                </SignedIn>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

