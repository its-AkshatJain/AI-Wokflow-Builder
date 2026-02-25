'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, MotionValue } from 'framer-motion'
import Image from 'next/image'

interface AIModelsSectionProps {
  isVisible?: boolean
}

const images = [
  '/images/landing/imagen_3.avif',
  '/images/landing/sd_3_5.avif',
  '/images/landing/gpt_img_1.avif',
  '/images/landing/recraft_v3.avif',
  '/images/landing/minimax_image.avif'
]

const modelNames = [
  'GPT img 1', 'Wan', 'SD 3.5', 'Runway Gen-4', 'Imagen 3',
  'Veo 3', 'Recraft V3', 'Kling', 'Flux Pro 1.1 Ultra',
  'Minimax video', 'Ideogram V3', 'Luma ray 2',
  'Minimax image 01', 'Hunyuan', 'Bria'
]

const AnimatedModelName = ({ name, index, totalModels, scrollYProgress }: { 
  name: string, index: number, totalModels: number, scrollYProgress: MotionValue<number> 
}) => {
  const segmentSize = 0.8 / totalModels
  const highlightDuration = segmentSize * 0.6
  const highlightStart = (index * segmentSize) + highlightDuration * 0.5
  const highlightEnd = ((index + 1) * segmentSize) - highlightDuration * 0.5

  const color = useTransform(
    scrollYProgress,
    [
      Math.max(0, highlightStart - highlightDuration),
      highlightStart,
      highlightEnd,
      Math.min(0.8, highlightEnd + highlightDuration)
    ],
    ['rgba(255,255,255,0.3)', '#FFFFFF', '#FFFFFF', 'rgba(255,255,255,0.3)']
  )

  const scale = useTransform(
    scrollYProgress,
    [highlightStart - highlightDuration, highlightStart, highlightEnd, highlightEnd + highlightDuration],
    [0.95, 1.05, 1.05, 0.95]
  )

  return (
    <motion.div 
      className="mb-4 sm:mb-6 md:mb-8 last:mb-0 transition-colors duration-300" 
      style={{ color, scale }} 
      suppressHydrationWarning
    >
      {name}
    </motion.div>
  )
}

const AnimatedImage = ({ src, index, totalImages, scrollYProgress }: {
  src: string, index: number, totalImages: number, scrollYProgress: MotionValue<number>
}) => {
  const segmentSize = 1 / totalImages
  const start = index * segmentSize
  const end = (index + 1) * segmentSize
  const isLast = index === totalImages - 1
  const fadeDuration = segmentSize * 0.2
  
  const fadeInStart = Math.max(0, start - fadeDuration)
  const fadeInEnd = start + fadeDuration
  const fadeOutStart = end - fadeDuration
  const fadeOutEnd = isLast ? 1 : Math.min(1, end + fadeDuration)

  let opacityRange = [0, 1, 1, 0]
  let scrollRange = [fadeInStart, fadeInEnd, fadeOutStart, fadeOutEnd]

  if (index === 0) {
    opacityRange = [1, 1, 1, 0]
    scrollRange = [0, fadeInEnd, fadeOutStart, fadeOutEnd]
  } else if (isLast) {
    opacityRange = [0, 1, 1, 1]
    scrollRange = [fadeInStart, fadeInEnd, fadeOutStart, 1]
  }

  const opacity = useTransform(scrollYProgress, scrollRange, opacityRange)
  const imageScale = useTransform(scrollYProgress, scrollRange, [1.1, 1, 1, 1.1])

  return (
    <motion.div
      className="absolute inset-0 w-full h-full overflow-hidden"
      style={{ opacity, zIndex: index }}
      suppressHydrationWarning
    >
      <motion.div style={{ scale: imageScale }} className="w-full h-full">
        <Image
          src={src}
          alt={`AI Model ${index + 1}`}
          fill
          priority={index === 0}
          unoptimized={true}
          className="object-cover brightness-[0.6] grayscale-[0.2]"
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-transparent" />
      </motion.div>
    </motion.div>
  )
}

export default function AIModelsSection({ isVisible }: AIModelsSectionProps) {
  const sectionRef = useRef<HTMLDivElement>(null)

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end end'],
  })

  // Move transform out of loop
  const textY = useTransform(scrollYProgress, [0, 0.8], ['0%', '-55%'])

  return (
    <section 
      ref={sectionRef} 
      className="relative w-full h-[400vh] bg-black"
    >
      <div 
        className="sticky top-0 h-screen w-full overflow-hidden"
        style={{ position: 'sticky', top: 0, zIndex: 10 }}
      >
        <div className="absolute inset-0 w-full h-full">
          {images.map((src, i) => (
            <AnimatedImage 
              key={i} 
              src={src} 
              index={i} 
              totalImages={images.length} 
              scrollYProgress={scrollYProgress} 
            />
          ))}
        </div>

        <div className="relative z-10 h-full w-full flex items-center overflow-hidden">
          <div className="max-w-7xl mx-auto px-6 md:px-12 w-full">
            <div className="flex flex-col lg:flex-row gap-12 lg:gap-24 items-center">
              <div className="flex-shrink-0 w-full lg:max-w-xl">
                <h2 className="text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-bold mb-8 text-white leading-[0.9] tracking-tighter font-display">
                  Use all AI <br/> models, together
                </h2>
                <p className="text-xl sm:text-2xl text-white/70 leading-relaxed font-sans max-w-lg">
                  Access every state-of-the-art model in one unified, node-based platform. Turn creative vision into scalable workflows.
                </p>
              </div>

              <motion.div
                style={{ y: textY }}
                className="flex-1 w-full lg:w-auto will-change-transform hidden md:block"
                suppressHydrationWarning
              >
                <div className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold leading-[1.05]">
                  {modelNames.map((model, index) => (
                    <AnimatedModelName 
                      key={index} 
                      name={model} 
                      index={index} 
                      totalModels={modelNames.length} 
                      scrollYProgress={scrollYProgress} 
                    />
                  ))}
                </div>
              </motion.div>

              <div className="md:hidden w-full mt-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  {modelNames.map((model, index) => (
                    <div
                      key={index}
                      className="text-lg sm:text-xl font-bold text-white/80 leading-tight"
                    >
                      {model}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
