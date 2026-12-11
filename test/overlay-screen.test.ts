import { beforeAll, describe, expect, it } from 'vitest'

// The web button's menu: This screen as a card (n_itzhv9, the phones' card on the web). The purpose shows
// clearly; who the screen is for, and why, opens on a row of its own.
interface Screen { title?: string; purpose?: string; personas?: { name: string; summary?: string; jobs?: string[] }[] }
interface CardWords {
  WHO: string
  JOBS: string
  whoValue(sc: Screen): string
  whoAria(sc: Screen): string
  purposeOf(sc: Screen): string
  screenAria(sc: Screen): string
  opens(sc: Screen): boolean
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
  it('names who the screen is for on a row of its own, or nothing', () => {
    expect(C.WHO).toBe('Who it is for')
    expect(C.JOBS).toBe('What they come here to do')
    expect(C.whoValue(appointments)).toBe('Clinic coordinator, Vet')
    expect(C.whoAria(appointments)).toBe('Who it is for, Clinic coordinator, Vet')
    expect(C.whoValue({ title: 'Patients' })).toBe('')
    expect(C.whoValue({ personas: [{ name: '  ' }] })).toBe('')
  })

  it("reads the card's text as a screen reader should, with or without a purpose", () => {
    expect(C.screenAria(appointments)).toBe('This screen, Appointments. See the day and move visits.')
    expect(C.screenAria({ title: 'Patients' })).toBe('This screen, Patients. No purpose written yet.')
    expect(C.purposeOf({ purpose: '  ' })).toBe('No purpose written yet.')
  })

  it('opens only when someone is named: who it is for, and why', () => {
    expect(C.opens(appointments)).toBe(true)
    expect(C.opens({ title: 'Patients', purpose: 'A long purpose that would be cut' })).toBe(false)
    expect(C.opens({ personas: [{ name: ' ' }] })).toBe(false)
  })
})
