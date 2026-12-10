import { beforeAll, describe, expect, it } from 'vitest'

// The web button's menu: This screen as a card, closed by default (n_itzhv9, the phones' card on the web).
interface Screen { title?: string; purpose?: string; personas?: { name: string; summary?: string; jobs?: string[] }[] }
interface CardWords {
  forLine(sc: Screen): string
  purposeOf(sc: Screen): string
  screenAria(sc: Screen): string
  opens(sc: Screen, cut: boolean): boolean
}
let C: CardWords
beforeAll(async () => {
  await import('../overlay/feedback.js')
  C = (globalThis as unknown as { __grndwrkScreenCard: CardWords }).__grndwrkScreenCard
})

const appointments: Screen = {
  title: 'Appointments',
  purpose: 'See the day and move visits',
  personas: [{ name: 'Clinic coordinator', summary: "Runs the clinic's day.", jobs: ['Move visits when a vet calls in sick'] }, { name: 'Vet' }],
}

describe('the web menu says This screen as the phones do', () => {
  it('names who the screen is for on one line, or nothing', () => {
    expect(C.forLine(appointments)).toBe('For Clinic coordinator, Vet')
    expect(C.forLine({ title: 'Patients' })).toBe('')
    expect(C.forLine({ personas: [{ name: '  ' }] })).toBe('')
  })

  it('reads the card as a screen reader should, with or without a purpose', () => {
    expect(C.screenAria(appointments)).toBe('This screen, Appointments. See the day and move visits. For Clinic coordinator, Vet.')
    expect(C.screenAria({ title: 'Patients' })).toBe('This screen, Patients. No purpose written yet.')
    expect(C.purposeOf({ purpose: '  ' })).toBe('No purpose written yet.')
  })

  it('opens only when there is more: someone it is for, or a purpose cut at two lines', () => {
    expect(C.opens(appointments, false)).toBe(true)
    expect(C.opens({ title: 'Patients', purpose: 'Short' }, false)).toBe(false)
    expect(C.opens({ title: 'Patients', purpose: 'Long' }, true)).toBe(true)
  })
})
