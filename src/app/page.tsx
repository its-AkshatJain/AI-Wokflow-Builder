'use client'

import { useEffect, useRef, useState } from 'react'
import { X, ArrowRightLeft, ToggleLeft } from 'lucide-react'
import Image from 'next/image'
import Navigation from '@src/components/landing/Navigation'
import HeroSection from '@src/components/landing/HeroSection'
import AIModelsSection from '@src/components/landing/AIModelsSection'
import ToolsSection from '@src/components/landing/ToolsSection'
import AstroNodeSection from '@src/components/landing/AstroNodeSection'
import Link from 'next/link'

export default function LandingPage() {
  const [scrollY, setScrollY] = useState(0)
  const [isVisible, setIsVisible] = useState<{ [key: string]: boolean }>({})
  const sectionRefs = useRef<{ [key: string]: HTMLElement | null }>({})

  useEffect(() => {
    const handleScroll = () => {
      setScrollY(window.scrollY)

      // Intersection Observer for scroll animations
      Object.keys(sectionRefs.current).forEach((key) => {
        const element = sectionRefs.current[key]
        if (element) {
          const rect = element.getBoundingClientRect()
          const isInView = rect.top < window.innerHeight * 0.8 && rect.bottom > 0
          if (isInView) {
            setIsVisible((prev) => ({ ...prev, [key]: true }))
          }
        }
      })
    }

    window.addEventListener('scroll', handleScroll)
    handleScroll() // Initial check

    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <div className="min-h-screen text-text-primary bg-bg-primary transition-colors duration-300">

      {/* Navigation */}
      <Navigation scrollY={scrollY} />

      {/* Hero Section */}
      <div
        ref={(el) => {
          sectionRefs.current['hero'] = el
        }}
      >
        <HeroSection
          isVisible={isVisible['hero'] || false}
        />
      </div>

      {/* Section: Use all AI models */}
      <div
        ref={(el) => {
          sectionRefs.current['ai-models'] = el
        }}
      >
        <AIModelsSection isVisible={isVisible['ai-models'] || false} />
      </div>

      {/* Section: Professional Tools */}
      <div
        ref={(el) => {
          sectionRefs.current['tools'] = el
        }}
      >
        <ToolsSection isVisible={isVisible['tools'] || false} />
      </div>

      {/* Section: Control the Outcome */}
      <section
        ref={(el) => {
          sectionRefs.current['control'] = el
        }}
        className="py-16 md:py-24 lg:py-32 px-4 md:px-8 relative overflow-hidden"
      >
        <div className="max-w-[1920px] mx-auto text-center">
          <div
            className={`transition-all duration-1000 ${
              isVisible['control']
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 translate-y-20'
            }`}
          >
            <h2 className="text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-bold mb-4 md:mb-6 text-text-primary leading-tight font-display px-4">
              Control the Outcome
            </h2>
            <p className="text-lg md:text-xl text-text-secondary max-w-3xl mx-auto leading-relaxed px-4">
              Layers, type, and blends—all the tools to bring your wildest ideas to life. Your creativity, our compositing power.
            </p>
          </div>
        </div>
      </section>

      {/* Mobile START NOW Button - Visible only on mobile, above Astro Node Section */}
      <div className="md:hidden py-8 px-4 flex justify-center bg-[#f5f5f5]">
        <Link
          href="/workflow"
          className="px-8 py-4 bg-[#FFD700] hover:bg-[#FFE44D] text-black font-semibold rounded-lg transition-all duration-300 tracking-wider text-base shadow-lg hover:shadow-xl hover:scale-105"
        >
          START NOW
        </Link>
      </div>

      {/* Astro Node Section */}
      <AstroNodeSection />

      {/* Section: Maximize your team ability */}
      <section
        ref={(el) => {
          sectionRefs.current['maximize'] = el
        }}
        className="py-16 md:py-24 lg:py-32 px-4 md:px-8 bg-bg-secondary relative"
      >
        <div className="max-w-[1920px] mx-auto">
          <div
            className={`text-center mb-8 md:mb-12 transition-all duration-1000 ${
              isVisible['maximize']
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 translate-y-20'
            }`}
          >
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold mb-6 md:mb-8 text-text-primary leading-tight font-display px-4">
              Maximize your team ability, by automatically generating a simplified UI
            </h2>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 md:gap-4 text-3xl md:text-4xl lg:text-5xl xl:text-6xl font-bold text-text-primary font-display mb-8 md:mb-12 px-4">
              <span className="text-center sm:text-left">From Workflow</span>
              <ToggleLeft className="w-10 h-10 md:w-12 md:h-12 lg:w-16 lg:h-16 text-text-primary flex-shrink-0" />
              <span className="text-center sm:text-left">to App Mode</span>
            </div>
          </div>
        </div>
      </section>

      {/* Section: Explore Our Workflows */}
      <section
        ref={(el) => {
          sectionRefs.current['workflows'] = el
        }}
        className="py-24 md:py-32 lg:py-48 px-6 bg-text-primary relative overflow-hidden"
      >
        <div className="max-w-7xl mx-auto">
          <div
            className={`text-center mb-16 md:mb-24 transition-all duration-1000 ${
              isVisible['workflows']
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 translate-y-20'
            }`}
          >
            <h2 className="text-5xl md:text-6xl lg:text-7xl font-bold mb-8 text-bg-primary tracking-tighter leading-[0.9] font-display">
              Explore our <br/> workflows
            </h2>
            <p className="text-xl md:text-2xl text-bg-primary/70 max-w-2xl mx-auto font-sans">
              From multi-layer compositing to matte manipulation, WorkflowX keeps up with your creativity with all the editing tools you recognize and rely on.
            </p>
          </div>
          {/* Images Side by Side - Styled as high-end screens */}
          <div className="grid md:grid-cols-2 gap-8 md:gap-12 max-w-6xl mx-auto">
              <div className="relative aspect-square rounded-2xl border border-white/10 bg-white/5 overflow-hidden shadow-2xl group transition-all duration-500 hover:scale-[1.02]">
                <Image
                  src="/images/landing/relight_product.avif"
                  alt="Relight Product"
                  fill
                  unoptimized={true}
                  className="object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                  quality={100}
                />
                <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-black/80 to-transparent">
                  <span className="text-sm font-bold text-white uppercase tracking-widest font-display">Relight Module</span>
                </div>
              </div>
              <div className="relative aspect-square rounded-2xl border border-white/10 bg-white/5 overflow-hidden shadow-2xl group transition-all duration-500 hover:scale-[1.02]">
                <Image
                  src="/images/landing/wan_lora.avif"
                  alt="Wan Lora Rotate"
                  fill
                  unoptimized={true}
                  className="object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                  quality={100}
                />
                <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-black/80 to-transparent">
                  <span className="text-sm font-bold text-white uppercase tracking-widest font-display">Wan Lora Integration</span>
                </div>
              </div>
            </div>
        </div>
      </section>

      {/* Section: Artificial Intelligence + Human Creativity + Footer */}
      <section
        ref={(el) => {
          sectionRefs.current['ai-creativity'] = el
        }}
        className="bg-bg-primary relative overflow-hidden border-t border-border"
      >
        <div className="py-24 md:py-32 lg:py-48 px-6">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col lg:flex-row gap-16 lg:gap-32">
              {/* LEFT SIDE - AI + Creativity Text */}
              <div className="flex-1 lg:max-w-2xl">
                <div
                  className={`transition-all duration-1000 ${
                    isVisible['ai-creativity']
                      ? 'opacity-100 translate-y-0'
                      : 'opacity-0 translate-y-20'
                  }`}
                >
                  <h2 className="text-6xl md:text-7xl lg:text-8xl font-bold mb-12 text-text-primary tracking-tighter leading-[0.9] font-display">
                    Artificial Intelligence
                    <br />
                    <span className="text-4xl md:text-5xl lg:text-6xl text-accent">+</span>
                    <br />
                    Human Creativity
                  </h2>
                  <p className="text-xl md:text-2xl text-text-secondary leading-relaxed font-sans">
                    WorkflowX is a new way to create. We're bridging the gap between AI capabilities and human creativity, to continue the tradition of craft in artistic expression. We call it{' '}
                    <span className="text-text-primary font-semibold">Artistic Intelligence</span>.
                  </p>
                </div>
              </div>

              {/* RIGHT SIDE - Footer Links */}
              <div className="flex-1 lg:max-w-xl">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-6 md:gap-8 mb-8 md:mb-12">
                  {/* Get Started */}
                  <div>
                    <h3 className="text-sm font-semibold text-text-primary mb-4">Get Started</h3>
                    <ul className="space-y-2">
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          request a Demo
                        </Link>
                      </li>
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          Pricing
                        </Link>
                      </li>
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          Enterprise
                        </Link>
                      </li>
                    </ul>
                  </div>

                  {/* Company */}
                  <div>
                    <h3 className="text-sm font-semibold text-text-primary mb-4">Company</h3>
                    <ul className="space-y-2">
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          About
                        </Link>
                      </li>
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          Careers
                        </Link>
                      </li>
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          Trust
                        </Link>
                      </li>
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          Terms
                        </Link>
                      </li>
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          Privacy
                        </Link>
                      </li>
                    </ul>
                  </div>

                  {/* Connect & Resources */}
                  <div>
                    <h3 className="text-sm font-semibold text-text-primary mb-4">Connect</h3>
                    <ul className="space-y-2 mb-6">
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          Collective
                        </Link>
                      </li>
                    </ul>
                    <h3 className="text-sm font-semibold text-text-primary mb-4">Resources</h3>
                    <ul className="space-y-2">
                      <li>
                        <Link href="#" className="text-sm text-text-secondary hover:text-text-primary transition-colors">
                          Knowledge center
                        </Link>
                      </li>
                    </ul>
                  </div>
                </div>

                {/* Get Started Button - Below Footer on Right */}
                <div className="mb-8 md:mb-12">
                  <Link
                    href="/workflow"
                    className="inline-block px-6 md:px-8 py-3 md:py-4 bg-[#FFD700] hover:bg-[#FFE44D] text-black text-sm md:text-base font-semibold rounded-lg transition-all duration-300 hover:scale-105 hover:shadow-xl hover:shadow-[#FFD700]/30"
                  >
                    Get Started
                  </Link>
                </div>

                {/* SOC 2 Certification */}
                <div className="mb-6 md:mb-8 pb-6 md:pb-8 border-b border-border">
                  <div className="flex items-center gap-2 md:gap-3 mb-2">
                    <div className="w-7 h-7 md:w-8 md:h-8 bg-bg-tertiary rounded flex items-center justify-center border border-border">
                      <span className="text-text-primary text-[10px] font-bold">SOC</span>
                    </div>
                    <span className="text-xs md:text-sm font-semibold text-text-primary">SOC 2 Type II Certified</span>
                  </div>
                  <p className="text-xs md:text-sm text-text-secondary">
                    Your data is protected with industry-standard security controls.
                  </p>
                </div>

                {/* Copyright */}
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-2 md:gap-3">
                    <div className="w-8 h-8 bg-text-primary rounded-lg flex items-center justify-center">
                      <span className="text-bg-primary text-sm font-bold font-display">X</span>
                    </div>
                    <span className="text-base md:text-lg font-semibold text-text-primary font-display">WorkflowX</span>
                    <div className="hidden sm:block w-px h-4 bg-border" />
                    <span className="text-xs text-text-secondary tracking-wider">ARTISTIC INTELLIGENCE</span>
                  </div>
                  <div className="text-xs md:text-sm text-text-secondary/60">
                    <p>WorkflowX © 2026. All rights reserved.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <style jsx>{`
        @keyframes float-3d {
          0%, 100% {
            transform: rotate(3deg) translateY(0px);
          }
          50% {
            transform: rotate(-3deg) translateY(-20px);
          }
        }

        @keyframes pulse-slow {
          0%, 100% {
            opacity: 0.1;
          }
          50% {
            opacity: 0.2;
          }
        }

        .animate-float-3d {
          animation: float-3d 8s ease-in-out infinite;
        }

        .animate-pulse-slow {
          animation: pulse-slow 4s ease-in-out infinite;
        }
      `}</style>
    </div>
  )
}
