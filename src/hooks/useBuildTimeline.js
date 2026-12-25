import { useCallback, useEffect, useRef, useState } from 'react'

function easeOutCubic(t) {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3)
}

function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

function clearElementBuildStyles(el) {
  el.style.removeProperty('--build-p')
  el.style.removeProperty('opacity')
  el.style.removeProperty('transform')
  el.style.removeProperty('clip-path')
  el.style.removeProperty('pointer-events')
  el.dataset.buildState = 'done'
}

function clearAllBuildElements() {
  document.documentElement.classList.remove('js-build-active')
  const nodes = document.querySelectorAll('[data-build]')
  nodes.forEach(clearElementBuildStyles)
}

function waitForAssets(timeoutMs) {
  const fontPromise =
    document.fonts && document.fonts.ready
      ? document.fonts.ready.catch(() => {})
      : Promise.resolve()

  const heroImg = document.querySelector('[data-build-hero-img]')
  const imgPromise = heroImg
    ? heroImg.complete
      ? Promise.resolve()
      : new Promise((resolve) => {
          heroImg.addEventListener('load', resolve, { once: true })
          heroImg.addEventListener('error', resolve, { once: true })
        })
    : Promise.resolve()

  const timeoutPromise = new Promise((resolve) => {
    window.setTimeout(resolve, timeoutMs)
  })

  return Promise.race([Promise.all([fontPromise, imgPromise]), timeoutPromise])
}

function getPrefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function useBuildTimeline(introConfig) {
  const [reducedMotion, setReducedMotion] = useState(() => getPrefersReducedMotion())
  const [phase, setPhase] = useState(() => (getPrefersReducedMotion() ? 'done' : 'measuring'))
  const [mode, setMode] = useState('intro') // 'intro' | 'extended'
  const [durationMs, setDurationMs] = useState(introConfig.firstRunDurationMs)
  const [progress, setProgress] = useState(0)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [frameState, setFrameState] = useState({ cursors: [], outlines: [], activeLabel: '' })
  const [replayCount, setReplayCount] = useState(0)

  const rafRef = useRef(0)
  const tasksRef = useRef([])
  const activeCursorsRef = useRef([])
  const elapsedRef = useRef(0)
  const lastTsRef = useRef(0)
  const pausedRef = useRef(false)
  const activeRunIdRef = useRef(0)
  const guidedScrollActiveRef = useRef(false)
  const modeRef = useRef('intro')
  const durationRef = useRef(introConfig.firstRunDurationMs)

  const stopLoop = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    lastTsRef.current = 0
  }, [])

  const finishImmediately = useCallback(() => {
    activeRunIdRef.current += 1
    guidedScrollActiveRef.current = false
    pausedRef.current = false
    stopLoop()
    clearAllBuildElements()
    setFrameState({ cursors: [], outlines: [], activeLabel: '' })
    setElapsedMs(durationRef.current)
    setProgress(1)
    setPhase('done')
  }, [stopLoop])

  // Watch reduced-motion changes live
  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e) => {
      setReducedMotion(e.matches)
      if (e.matches) {
        finishImmediately()
      }
    }
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [finishImmediately])

  // User scroll/wheel/touch cancels any guided camera movement immediately
  useEffect(() => {
    const cancelCamera = () => {
      guidedScrollActiveRef.current = false
    }
    const onKeyDown = (e) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Space', ' '].includes(e.key)) {
        cancelCamera()
      }
    }
    window.addEventListener('wheel', cancelCamera, { passive: true })
    window.addEventListener('touchstart', cancelCamera, { passive: true })
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('wheel', cancelCamera)
      window.removeEventListener('touchstart', cancelCamera)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const buildTasks = useCallback(
    (runMode) => {
      const isMobile = window.innerWidth < 768
      const maxCursors = isMobile ? 2 : introConfig.cursors.length
      const chosenCursors = introConfig.cursors.slice(0, maxCursors)
      activeCursorsRef.current = chosenCursors

      const totalMs =
        runMode === 'extended'
          ? introConfig.extendedDurationMs
          : introConfig.firstRunDurationMs
      durationRef.current = totalMs
      setDurationMs(totalMs)
      modeRef.current = runMode
      setMode(runMode)

      const allNodes = Array.from(document.querySelectorAll('[data-build]'))
      const scrollX = window.scrollX
      const scrollY = window.scrollY

      const scopedNodes =
        runMode === 'extended'
          ? allNodes
          : allNodes.filter((el) => el.dataset.buildScope !== 'extended')

      // Ensure non-scoped nodes stay immediately visible
      allNodes.forEach((el) => {
        if (!scopedNodes.includes(el)) {
          clearElementBuildStyles(el)
        }
      })

      // Sort by explicit build order, then top-to-bottom
      scopedNodes.sort((a, b) => {
        const oa = Number(a.dataset.buildOrder ?? 50)
        const ob = Number(b.dataset.buildOrder ?? 50)
        if (oa !== ob) return oa - ob
        return a.getBoundingClientRect().top - b.getBoundingClientRect().top
      })

      const measured = scopedNodes
        .map((el, idx) => {
          const rect = el.getBoundingClientRect()
          if (rect.width < 2 || rect.height < 2) {
            clearElementBuildStyles(el)
            return null
          }
          const assignedCursor =
            chosenCursors.find((c) => c.id === el.dataset.buildAgent) ||
            chosenCursors[idx % chosenCursors.length]

          return {
            id: `${el.dataset.build}-${idx}`,
            el,
            label: el.dataset.buildLabel || el.dataset.build || 'Element',
            type: el.dataset.buildType || 'fade',
            cursorId: assignedCursor.id,
            color: assignedCursor.color,
            cursorName: assignedCursor.name,
            docLeft: rect.left + scrollX,
            docTop: rect.top + scrollY,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          }
        })
        .filter(Boolean)

      const count = measured.length
      if (!count) return []

      // Schedule overlapping staggered tasks so multiple colored cursors & outlines animate concurrently
      const spanStart = 90
      const spanEnd = totalMs - 360
      const taskDuration = runMode === 'extended' ? 1150 : 1280
      const usable = Math.max(300, spanEnd - spanStart - taskDuration)

      return measured.map((task, idx) => {
        const ratio = count === 1 ? 0 : idx / (count - 1)
        const startMs = Math.round(spanStart + ratio * usable)
        const endMs = Math.min(totalMs - 140, startMs + taskDuration)
        return {
          ...task,
          startMs,
          endMs,
        }
      })
    },
    [introConfig]
  )

  const renderAtTime = useCallback((tMs) => {
    const tasks = tasksRef.current
    const totalMs = durationRef.current
    const clamped = Math.max(0, Math.min(totalMs, tMs))
    const vw = window.innerWidth
    const vh = window.innerHeight
    const sx = window.scrollX
    const sy = window.scrollY

    // Optional subtle guided scroll during extended replay on desktop ONLY
    if (guidedScrollActiveRef.current && modeRef.current === 'extended' && vw >= 768) {
      const workEl = document.getElementById('work')
      const expEl = document.getElementById('experience')
      const maxWorkY = workEl ? Math.max(0, workEl.offsetTop - 90) : 0
      const maxExpY = expEl ? Math.max(0, expEl.offsetTop - 90) : maxWorkY
      let targetScroll = 0
      if (clamped > 3200 && clamped <= 6000) {
        targetScroll = maxWorkY * easeInOutCubic((clamped - 3200) / 1100)
      } else if (clamped > 6000 && clamped < totalMs - 800) {
        targetScroll =
          maxWorkY + (maxExpY - maxWorkY) * easeInOutCubic((clamped - 6000) / 900)
      } else if (clamped >= totalMs - 800) {
        targetScroll = maxExpY * (1 - easeInOutCubic((clamped - (totalMs - 800)) / 700))
      }
      window.scrollTo(0, targetScroll)
    }

    const outlines = []
    let latestActiveLabel = ''

    tasks.forEach((task) => {
      const rawP = (clamped - task.startMs) / Math.max(1, task.endMs - task.startMs)
      const p = Math.max(0, Math.min(1, rawP))
      const eased = easeOutCubic(p)

      if (p <= 0) {
        task.el.dataset.buildState = 'queued'
        task.el.style.setProperty('--build-p', '0')
      } else if (p < 1) {
        task.el.dataset.buildState = 'building'
        task.el.style.setProperty('--build-p', eased.toFixed(4))
        latestActiveLabel = `${task.cursorName} → ${task.label}`

        // Only draw outlines when the element is near the viewport
        const left = task.docLeft - sx
        const top = task.docTop - sy
        if (top + task.height > -80 && top < vh + 80) {
          outlines.push({
            id: task.id,
            left,
            top,
            width: task.width,
            height: task.height,
            color: task.color,
            label: task.label,
            cursorName: task.cursorName,
            progress: eased,
            sizeText: `${task.width}×${task.height}`,
          })
        }
      } else {
        task.el.dataset.buildState = 'done'
        task.el.style.setProperty('--build-p', '1')
      }
    })

    // Compute smooth cursor trajectories across each cursor's assigned tasks
    const cursors = activeCursorsRef.current.map((cursor, cIdx) => {
      const assigned = tasks.filter((t) => t.cursorId === cursor.id)
      const homeX = vw * (0.18 + (cIdx / Math.max(1, activeCursorsRef.current.length)) * 0.64)
      const homeY = vh * (0.16 + (cIdx % 2) * 0.56)

      if (!assigned.length) {
        return {
          ...cursor,
          x: homeX,
          y: homeY,
          clicking: false,
          opacity: clamped > totalMs - 320 ? 0 : 0.75,
          activeTask: '',
        }
      }

      const targetPoint = (t) => ({
        x: Math.max(24, Math.min(vw - 36, t.docLeft - sx + t.width * 0.5)),
        y: Math.max(24, Math.min(vh - 36, t.docTop - sy + Math.min(t.height * 0.45, 160))),
      })

      let x = homeX
      let y = homeY
      let clicking = false
      let activeTask = ''

      const first = assigned[0]
      const last = assigned[assigned.length - 1]

      if (clamped < first.startMs) {
        const moveP = easeInOutCubic(Math.min(1, clamped / Math.max(180, first.startMs)))
        const pt = targetPoint(first)
        x = homeX + (pt.x - homeX) * moveP
        y = homeY + (pt.y - homeY) * moveP
        activeTask = first.label
      } else if (clamped >= last.endMs) {
        const exitP = easeInOutCubic(
          Math.min(1, (clamped - last.endMs) / Math.max(200, totalMs - last.endMs))
        )
        const pt = targetPoint(last)
        const exitX = cIdx % 2 === 0 ? -90 : vw + 90
        const exitY = cIdx < 2 ? -50 : vh + 40
        x = pt.x + (exitX - pt.x) * exitP
        y = pt.y + (exitY - pt.y) * exitP
      } else {
        for (let i = 0; i < assigned.length; i++) {
          const cur = assigned[i]
          const next = assigned[i + 1]
          const curPt = targetPoint(cur)

          if (clamped >= cur.startMs && clamped <= cur.endMs) {
            // Sweep diagonally slightly inside the box like a design tool drag
            const sweepP = easeOutCubic((clamped - cur.startMs) / (cur.endMs - cur.startMs))
            const startX = Math.max(24, Math.min(vw - 36, cur.docLeft - sx + 14))
            const startY = Math.max(24, Math.min(vh - 36, cur.docTop - sy + 14))
            const endX = Math.max(
              24,
              Math.min(vw - 36, cur.docLeft - sx + Math.min(cur.width - 14, cur.width * 0.85))
            )
            const endY = Math.max(
              24,
              Math.min(vh - 36, cur.docTop - sy + Math.min(cur.height - 14, 170))
            )
            x = startX + (endX - startX) * sweepP
            y = startY + (endY - startY) * sweepP
            clicking = sweepP < 0.25 || (sweepP > 0.78 && sweepP < 0.96)
            activeTask = cur.label
            break
          }

          if (next && clamped > cur.endMs && clamped < next.startMs) {
            const glideP = easeInOutCubic((clamped - cur.endMs) / (next.startMs - cur.endMs))
            const nextPt = targetPoint(next)
            x = curPt.x + (nextPt.x - curPt.x) * glideP
            y = curPt.y + (nextPt.y - curPt.y) * glideP
            activeTask = next.label
            break
          }
        }
      }

      const fadeIn = Math.min(1, clamped / 160)
      const fadeOut = clamped > totalMs - 260 ? Math.max(0, (totalMs - clamped) / 260) : 1

      return {
        ...cursor,
        x,
        y,
        clicking,
        opacity: fadeIn * fadeOut,
        activeTask,
      }
    })

    setFrameState({
      cursors,
      outlines,
      activeLabel: latestActiveLabel || 'Finishing layout',
    })
    setElapsedMs(clamped)
    setProgress(totalMs > 0 ? clamped / totalMs : 1)
  }, [])

  const startRun = useCallback(
    async (runMode = 'intro', shouldScrollTop = false) => {
      if (getPrefersReducedMotion()) {
        clearAllBuildElements()
        setReducedMotion(true)
        setPhase('done')
        setProgress(1)
        return
      }

      const runId = ++activeRunIdRef.current
      stopLoop()
      pausedRef.current = false
      elapsedRef.current = 0
      guidedScrollActiveRef.current = runMode === 'extended' && window.innerWidth >= 768

      if (shouldScrollTop) {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
      }

      setPhase('measuring')
      setProgress(0)
      setElapsedMs(0)
      setFrameState({ cursors: [], outlines: [], activeLabel: '' })

      await waitForAssets(introConfig.measureTimeoutMs)
      if (runId !== activeRunIdRef.current) return

      // Wait one layout frame so fonts/images settle into final geometry
      await new Promise((resolve) => window.requestAnimationFrame(resolve))
      if (runId !== activeRunIdRef.current) return

      // Clear any previous inline state before fresh measurement
      clearAllBuildElements()
      const tasks = buildTasks(runMode)
      if (!tasks.length) {
        finishImmediately()
        return
      }

      tasksRef.current = tasks
      document.documentElement.classList.add('js-build-active')

      // Mark queued tasks before painting first frame
      tasks.forEach((task) => {
        task.el.dataset.buildState = 'queued'
        task.el.style.setProperty('--build-p', '0')
      })

      setPhase('playing')
      renderAtTime(0)

      const tick = (now) => {
        if (runId !== activeRunIdRef.current) return
        if (!lastTsRef.current) lastTsRef.current = now
        const delta = Math.min(64, now - lastTsRef.current)
        lastTsRef.current = now

        if (!pausedRef.current) {
          elapsedRef.current += delta
          if (elapsedRef.current >= durationRef.current) {
            finishImmediately()
            return
          }
          renderAtTime(elapsedRef.current)
        }
        rafRef.current = window.requestAnimationFrame(tick)
      }

      rafRef.current = window.requestAnimationFrame(tick)
    },
    [buildTasks, finishImmediately, introConfig.measureTimeoutMs, renderAtTime, stopLoop]
  )

  // Initial mount run (deferred to a macrotask so effects don't setState synchronously)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      startRun('intro', false)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      activeRunIdRef.current += 1
      stopLoop()
      clearAllBuildElements()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const togglePause = useCallback(() => {
    if (phase === 'playing') {
      pausedRef.current = true
      setPhase('paused')
    } else if (phase === 'paused') {
      pausedRef.current = false
      lastTsRef.current = 0
      setPhase('playing')
    }
  }, [phase])

  const replay = useCallback(
    (runMode = 'extended') => {
      setReplayCount((c) => c + 1)
      startRun(runMode, true)
    },
    [startRun]
  )

  const skip = useCallback(() => {
    finishImmediately()
  }, [finishImmediately])

  return {
    phase,
    mode,
    progress,
    elapsedMs,
    durationMs,
    reducedMotion,
    replayCount,
    frameState,
    isActive: phase === 'measuring' || phase === 'playing' || phase === 'paused',
    skip,
    replay,
    togglePause,
  }
}
