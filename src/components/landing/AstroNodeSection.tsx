'use client'

import Image from 'next/image'

export default function AstroNodeSection() {
  return (
    <div className="min-h-screen h-auto lg:h-screen px-6 py-12 lg:py-0 relative overflow-hidden flex items-center bg-bg-primary">
      <div className="max-w-7xl mx-auto w-full">
        <div className="flex flex-col lg:flex-row gap-8 h-full">
          {/* LEFT SIDEBAR - EDITOR CONTROLS */}
          <div className="w-full lg:w-72 bg-bg-secondary border border-border rounded-2xl p-6 shadow-xl overflow-y-auto">
            <div className="mb-8">
              <h3 className="text-text-primary text-xs font-bold mb-6 uppercase tracking-[0.2em] font-display">Scene Layers</h3>
              <div className="space-y-1.5">
                {['CANVAS', 'WALKIE TALKIE', 'TEXT LAYER', 'ASTRONAUT', 'SPACESHIP'].map((layer, index) => (
                  <div
                    key={index}
                    className={`px-4 py-2.5 rounded-xl text-[11px] font-bold tracking-tight flex items-center gap-3 transition-all duration-200 ${
                      layer === 'ASTRONAUT' 
                        ? 'bg-text-primary text-bg-primary shadow-lg scale-[1.02]' 
                        : 'bg-bg-tertiary text-text-secondary hover:bg-border/40 cursor-pointer'
                    }`}
                  >
                    <div className={`w-1.5 h-1.5 rounded-full ${layer === 'ASTRONAUT' ? 'bg-accent' : 'bg-text-muted'}`} />
                    {layer}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-8">
              <div>
                <h4 className="text-text-muted text-[10px] font-bold mb-4 uppercase tracking-[0.2em] font-display">Dimensions</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-bg-tertiary p-3 rounded-xl border border-border/50">
                    <span className="block text-[11px] text-text-muted mb-1">WIDTH</span>
                    <span className="text-xs font-bold text-text-primary">1024px</span>
                  </div>
                  <div className="bg-bg-tertiary p-3 rounded-xl border border-border/50">
                    <span className="block text-[11px] text-text-muted mb-1">HEIGHT</span>
                    <span className="text-xs font-bold text-text-primary">1240px</span>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-text-muted text-[10px] font-bold mb-4 uppercase tracking-[0.2em] font-display">Transform</h4>
                <div className="space-y-3">
                  <div className="flex justify-between items-center py-2 border-b border-border/50">
                    <span className="text-[11px] font-bold text-text-secondary">ROTATION</span>
                    <span className="text-xs font-bold text-text-primary">90°</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-border/50">
                    <span className="text-[11px] font-bold text-text-secondary">OPACITY</span>
                    <span className="text-xs font-bold text-text-primary">100%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* MAIN CANVAS AREA - CENTER */}
          <div className="flex-1 relative bg-bg-secondary border border-border rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center min-h-[500px] lg:h-[700px]">
            {/* Dynamic Background */}
            <div className="absolute inset-0 z-0">
               <div className="absolute inset-0 bg-gradient-to-br from-accent/10 to-transparent" />
               <div
                  className="absolute inset-0 opacity-[0.1]"
                  style={{
                    backgroundImage: `radial-gradient(circle at 2px 2px, var(--text-primary) 1px, transparent 0)`,
                    backgroundSize: '32px 32px',
                  }}
                />
            </div>
            
            <div className="relative w-full h-full flex flex-col items-center justify-center z-10 transition-transform duration-700 hover:scale-[1.02]">
              <div className="relative w-[300px] h-[300px] md:w-[400px] md:h-[400px] mb-8">
                <Image
                  src="/images/landing/astro.avif"
                  alt="Astronaut"
                  fill
                  unoptimized={true}
                  className="object-contain drop-shadow-[0_20px_50px_rgba(0,0,0,0.3)]"
                  quality={100}
                  priority
                />
              </div>
              
              <div className="text-center group">
                <div className="text-text-muted text-[10px] font-bold uppercase tracking-[0.3em] mb-2 font-display">Directed by</div>
                <div className="text-text-primary text-xl md:text-2xl font-bold tracking-tight font-display pr-4 group-hover:text-accent transition-colors">Michael Abernathy</div>
              </div>
            </div>

            {/* Phone Image overlay */}
            <div className="absolute bottom-12 right-12 w-[160px] h-[240px] md:w-[220px] md:h-[330px] z-20 group">
              <div className="relative w-full h-full transition-all duration-500 group-hover:rotate-[-5deg] group-hover:scale-105">
                <Image
                  src="/images/landing/phone.avif"
                  alt="Phone"
                  fill
                  unoptimized={true}
                  className="object-contain drop-shadow-[0_30px_60px_rgba(0,0,0,0.4)]"
                  quality={100}
                />
              </div>
            </div>
          </div>

          {/* RIGHT SIDEBAR - PROPERTIES */}
          <div className="w-full lg:w-72 bg-bg-secondary border border-border rounded-2xl p-6 shadow-xl overflow-y-auto">
            <h4 className="text-text-primary text-xs font-bold mb-6 uppercase tracking-[0.2em] font-display">Typography</h4>
            <div className="space-y-6">
              <div className="bg-bg-tertiary p-4 rounded-xl border border-border/50">
                <span className="block text-[11px] text-text-muted mb-2 uppercase tracking-widest">Selected Font</span>
                <span className="text-xs font-bold text-text-primary font-display uppercase tracking-wider pr-4">Space Grotesk</span>
              </div>
              
              <div className="space-y-4">
                <div className="flex justify-between items-center bg-bg-tertiary p-3 rounded-xl pr-4">
                   <span className="text-[11px] font-bold text-text-muted">SIZE</span>
                   <span className="text-xs font-bold text-text-primary">48px</span>
                </div>
                <div className="flex justify-between items-center bg-bg-tertiary p-3 rounded-xl pr-4">
                   <span className="text-[11px] font-bold text-text-muted">WEIGHT</span>
                   <span className="text-xs font-bold text-text-primary">BOLD</span>
                </div>
              </div>

              <div>
                <h4 className="text-text-muted text-[11px] font-bold mb-4 uppercase tracking-[0.2em] font-display">Blend Settings</h4>
                <div className="flex gap-2">
                   {['NORMAL', 'MULTIPLY', 'OVERLAY'].map(mode => (
                     <div key={mode} className={`px-2 py-1.5 rounded-lg text-[9px] font-bold border transition-all ${mode === 'NORMAL' ? 'bg-text-primary text-bg-primary border-text-primary' : 'bg-transparent text-text-muted border-border'}`}>
                       {mode}
                     </div>
                   ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
