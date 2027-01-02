import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LinkButton } from '@/components/Button'

describe('LinkButton', () => {
  it('renders as a link with the given href', () => {
    render(<LinkButton href="/">Back to home</LinkButton>)
    const link = screen.getByRole('link', { name: 'Back to home' })
    expect(link).toHaveAttribute('href', '/')
  })

  it('applies the button classes for the chosen variant and size', () => {
    render(
      <LinkButton href="/" variant="secondary" size="lg">
        Secondary
      </LinkButton>
    )
    const link = screen.getByRole('link', { name: 'Secondary' })
    expect(link.className).toMatch(/button/)
    expect(link.className).toMatch(/secondary/)
    expect(link.className).toMatch(/lg/)
  })

  it('defaults to the primary variant and md size', () => {
    render(<LinkButton href="/">Default</LinkButton>)
    const link = screen.getByRole('link', { name: 'Default' })
    expect(link.className).toMatch(/primary/)
    expect(link.className).toMatch(/md/)
  })

  it('applies an extra className', () => {
    render(
      <LinkButton href="/" className="my-class">
        Label
      </LinkButton>
    )
    expect(screen.getByRole('link', { name: 'Label' })).toHaveClass('my-class')
  })
})
