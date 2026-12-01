import { useCallback, useEffect, useState } from 'react'
import { Rating } from 'ts-fsrs'
import type { Grade } from 'ts-fsrs'
import { rateCard, ratingPatch } from './fsrs'
import { exportProgress, importProgress, loadProgress, PROGRESS_CHANGE, PROGRESS_KEY, saveProgress } from './storage'
import type { StationState } from './storage'

// 页面在停留满五秒或用户主动标记时调用，可传入自测结果对应的评分。
function setStationState(id: string, state: StationState, rating: Grade = Rating.Good) {
  const now = new Date()
  const at = now.toISOString()
  saveProgress(p => {
    const review = ratingPatch(p, 'st:' + id, rating, now)
    return { ...review, stations: { [id]: { state, updatedAt: at, lastViewedAt: at } },
      events: [...review.events, { type: 'view', at, ref: id }] }
  })
}

function recordQuiz(id: string, correct: boolean, grade?: Grade) {
  const now = new Date()
  const at = now.toISOString()
  saveProgress(p => {
    const old = p.quiz[id] ?? { attempts: [], wrongCount: 0 }
    const rating = grade ?? (!correct ? Rating.Again : old.wrongCount ? Rating.Hard : Rating.Good)
    const review = ratingPatch(p, 'q:' + id, rating, now)
    return { ...review, quiz: { [id]: { attempts: [...old.attempts, { at, correct }],
      wrongCount: old.wrongCount + Number(!correct), lastCorrect: correct } },
      events: [...review.events, { type: 'quiz', at, ref: id }] }
  })
}

function addMark(ref: string, quote: string, note?: string) {
  const at = new Date().toISOString()
  saveProgress(p => ({ marks: { [ref]: [...(p.marks[ref] ?? []), { at, quote, note }] },
    events: [...p.events, { at, type: 'mark', ref }] }))
}
function removeMark(ref: string, index: number) {
  saveProgress(p => ({ marks: { [ref]: (p.marks[ref] ?? []).filter((_, i) => i !== index) } }))
}

export function useProgress() {
  const [progress, setProgress] = useState(loadProgress)
  const refresh = useCallback(() => setProgress(loadProgress()), [])
  useEffect(() => {
    const external = (event: StorageEvent) => {
      if (event.key === null || event.key === PROGRESS_KEY) refresh()
    }
    window.addEventListener(PROGRESS_CHANGE, refresh)
    window.addEventListener('storage', external)
    refresh()
    return () => {
      window.removeEventListener(PROGRESS_CHANGE, refresh)
      window.removeEventListener('storage', external)
    }
  }, [refresh])
  return { progress, setStationState, recordQuiz, addMark, removeMark, rate: rateCard, refresh,
    importData: importProgress, exportData: exportProgress }
}
