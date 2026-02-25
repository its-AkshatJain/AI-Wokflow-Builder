'use client'

import Link from 'next/link'
import MovableNodes from './MovableNodes'

interface HeroSectionProps {
  isVisible: boolean
}

export default function HeroSection({ isVisible }: HeroSectionProps) {
  return (
    <section
      className="relative min-h-screen flex flex-col items-center justify-center overflow-hidden bg-bg-primary pt-20 sm:pt-24"
    >
      {/* Dynamic background elements */}
      <div
        className="absolute inset-0 z-0 opacity-40"
        style={{
          backgroundImage: `
            radial-gradient(circle at 2px 2px, var(--border) 1px, transparent 0)
          `,
          backgroundSize: '40px 40px',
        }}
      />
      
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full max-w-7xl">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-accent/20 blur-[120px] rounded-full animate-pulse-slow" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-type-text/10 blur-[120px] rounded-full animate-pulse-slow" style={{ animationDelay: '2s' }} />
      </div>

      {/* Main Hero Content */}
      <div
        className={`relative z-10 max-w-7xl mx-auto px-6 w-full transition-all duration-1000 ${
          isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'
        }`}
      >
        <div className="pt-20 pb-16 text-center md:text-left">
          <div className='flex flex-col md:flex-row md:items-end gap-6 md:gap-12'>
            <h1 className="text-6xl sm:text-7xl md:text-8xl lg:text-9xl font-bold leading-[0.9] tracking-tighter text-text-primary font-display flex-shrink-0">
              WorkflowX
            </h1>
            <div className='md:flex-1 pb-2'>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-semibold leading-tight text-text-primary mb-4 font-display">
                Artistic Intelligence
              </h2>
              <p className="text-lg sm:text-xl text-text-secondary max-w-2xl leading-relaxed">
                Turn your creative vision into scalable workflows. Access all AI models and professional editing tools in one node-based platform.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Movable Connected Nodes */}
      <div className="relative z-10 w-full">
        <MovableNodes isVisible={isVisible} />
      </div>
    </section>
  )
}

