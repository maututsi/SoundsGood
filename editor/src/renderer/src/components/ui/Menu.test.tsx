import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Menu } from './Menu'

function renderMenu(): { rename: () => void; remove: () => void } {
  const rename = vi.fn()
  const remove = vi.fn()
  render(
    <>
      <Menu
        label="Opciones"
        icon={<svg />}
        items={[
          { label: 'Renombrar', onSelect: rename },
          { label: 'Mover a la papelera', onSelect: remove, danger: true }
        ]}
      />
      <button>Afuera</button>
    </>
  )
  return { rename, remove }
}

const trigger = (): HTMLElement => screen.getByRole('button', { name: 'Opciones' })

describe('Menu', () => {
  it('se abre, enfoca la primera opción y la ejecuta al hacer clic', () => {
    const { rename } = renderMenu()
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(trigger())
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitem', { name: 'Renombrar' })).toHaveFocus()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Renombrar' }))
    expect(rename).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger()).toHaveFocus()
  })

  it('se navega con las flechas', () => {
    renderMenu()
    fireEvent.click(trigger())

    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Renombrar' }), { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Mover a la papelera' })).toHaveFocus()

    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Mover a la papelera' }), {
      key: 'ArrowDown'
    })
    expect(screen.getByRole('menuitem', { name: 'Renombrar' })).toHaveFocus()
  })

  it('Escape lo cierra y regresa el foco al botón', () => {
    const { rename, remove } = renderMenu()
    fireEvent.click(trigger())

    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Renombrar' }), { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger()).toHaveFocus()
    expect(rename).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  it('un clic fuera lo cierra', () => {
    renderMenu()
    fireEvent.click(trigger())

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Afuera' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
