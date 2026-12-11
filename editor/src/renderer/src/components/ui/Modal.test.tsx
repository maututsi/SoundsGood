import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { Modal } from './Modal'

describe('Modal', () => {
  it('no renderiza nada cuando está cerrado', () => {
    render(<Modal open={false} onClose={vi.fn()} title="Grabar audio" />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('se identifica con su título y descripción', () => {
    render(
      <Modal
        open
        onClose={vi.fn()}
        title="Grabar audio"
        description="Presiona cuando quieras comenzar a grabar"
      />
    )
    const dialog = screen.getByRole('dialog', { name: 'Grabar audio' })
    expect(dialog).toHaveAccessibleDescription('Presiona cuando quieras comenzar a grabar')
    expect(dialog).toHaveFocus()
  })

  it('se cierra con Escape', () => {
    const onClose = vi.fn()
    render(<Modal open onClose={onClose} title="Grabar audio" />)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('se cierra al hacer clic fuera, pero no dentro', () => {
    const onClose = vi.fn()
    render(<Modal open onClose={onClose} title="Grabar audio" />)

    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.mouseDown(screen.getByTestId('modal-overlay'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('la ✕ solo sale con closeButton, cierra como Escape y se puede desactivar', () => {
    const onClose = vi.fn()
    const { rerender } = render(<Modal open onClose={onClose} title="Grabar audio" />)
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument()

    rerender(<Modal open onClose={onClose} title="Grabar audio" closeButton />)
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(<Modal open onClose={onClose} title="Grabar audio" closeButton closeDisabled />)
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled()
  })

  it('regresa el foco al botón que lo abrió', () => {
    function Example(): React.JSX.Element {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Abrir</button>
          <Modal open={open} onClose={() => setOpen(false)} title="Grabar audio" />
        </>
      )
    }
    render(<Example />)
    const opener = screen.getByRole('button', { name: 'Abrir' })
    opener.focus()

    fireEvent.click(opener)
    expect(screen.getByRole('dialog')).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(opener).toHaveFocus()
  })
})
