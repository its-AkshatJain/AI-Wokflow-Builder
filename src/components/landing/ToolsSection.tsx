'use client'

import Image from 'next/image'

interface ToolsSectionProps {
  isVisible: boolean
}

export default function ToolsSection({ isVisible }: ToolsSectionProps) {
  const tools = [
    { name: 'Invert', position: 'right', top: '5%', leftOffset: null, rightOffset: '30px', image: null },
    { name: 'outpaint', position: 'left', top: '18%', leftOffset: '-60px', rightOffset: null, image: null },
    { name: 'Crop', position: 'left', top: '32%', leftOffset: '-200px', rightOffset: null, image: null },
    { name: 'Inpaint', position: 'left', top: '48%', leftOffset: '-40px', rightOffset: null, image: null },
    { name: 'Mask extractor', position: 'right', top: '20%', leftOffset: null, rightOffset: '-80px', image: null },
    { name: 'upscale', position: 'left', top: '62%', leftOffset: '-160px', rightOffset: null, image: null },
    { name: 'z depth extractor', position: 'right', top: '35%', leftOffset: null, rightOffset: '-200px', image: null },
    { name: 'image describer', position: 'right', top: '50%', leftOffset: null, rightOffset: '-30px', image: '/images/landing/image_describer.avif' },
    { name: 'channels', position: 'right', top: '65%', leftOffset: null, rightOffset: '-180px', image: '/images/landing/channels.avif' },
    { name: 'Painter', position: 'right', top: '78%', leftOffset: null, rightOffset: '30px', image: null },
    { name: 'Relight', position: 'left', top: '75%', leftOffset: '30px', rightOffset: null, image: '/images/landing/relight_product.avif' },
  ]

  return (
    <section className="py-24 md:py-32 lg:py-48 px-6 bg-bg-primary relative overflow-hidden transition-colors duration-300">
      {/* Grid pattern overlay */}
      <div
        className="absolute inset-0 opacity-[0.4]"
        style={{
          backgroundImage: `
            radial-gradient(circle at 1.5px 1.5px, var(--border) 1px, transparent 0)
          `,
          backgroundSize: '32px 32px',
        }}
      />

      <div className="relative z-10 max-w-7xl mx-auto">
        <div className="text-center mb-24 lg:mb-32">
          <h2 className="text-5xl md:text-6xl lg:text-7xl font-bold mb-8 text-text-primary tracking-tighter leading-[0.9] font-display">
            Professional tools <br/> in one workflow
          </h2>
          <p className="text-xl md:text-2xl text-text-secondary max-w-2xl mx-auto font-sans">
            Multi-layer compositing, matte manipulation, and upscale features. 
            Everything you rely on, now powered by AI.
          </p>
        </div>

        {/* Central Image with Tools Around */}
        <div className="relative max-w-5xl h-[300px] sm:h-[400px] md:h-[500px] lg:h-[600px] mx-auto group">
          <Image
            src="/images/landing/product_default.avif"
            alt="WorkflowX Product Dashboard"
            fill
            unoptimized={true}
            className="object-contain transition-transform duration-1000 group-hover:scale-[1.05]"
            quality={100}
            priority
            sizes="(max-width: 1792px) 100vw, 1792px"
            style={{
              transformOrigin: 'bottom',
            }}
          />
          
          <div className="absolute inset-0 bg-gradient-to-t from-bg-primary/20 to-transparent pointer-events-none" />

          {/* Floating Tool Buttons - Styled as "Nodes" */}
          {tools.map((tool, index) => (
            <div
              key={index}
              className={`absolute group cursor-pointer transition-all duration-700 hidden lg:block ${
                isVisible
                  ? 'opacity-100 translate-x-0 translate-y-0'
                  : 'opacity-0 scale-90'
              }`}
              style={{
                top: tool.top,
                left: tool.position === 'left' ? tool.leftOffset || '-100px' : undefined,
                right: tool.position === 'right' ? tool.rightOffset || '-100px' : undefined,
                transitionDelay: `${index * 0.05}s`,
                zIndex: 20
              }}
            >
              <div className="px-5 py-3 bg-bg-secondary/90 backdrop-blur-md border border-border rounded-xl shadow-[0_8px_30px_rgba(0,0,0,0.12)] hover:shadow-[0_8px_30px_rgba(0,0,0,0.2)] transition-all duration-300 hover:-translate-y-1 hover:border-text-primary group flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]" />
                <span className="text-sm font-bold text-text-primary tracking-tight font-display uppercase">
                  {tool.name}
                </span>
              </div>
            </div>
          ))}
        </div>
        
        {/* Mobile View of Tools */}
        <div className="lg:hidden mt-12 flex flex-wrap justify-center gap-3">
          {tools.filter(t => !t.image).map((tool, index) => (
            <div key={index} className="px-4 py-2 bg-bg-tertiary border border-border rounded-xl text-xs font-bold font-display uppercase text-text-secondary">
              {tool.name}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
