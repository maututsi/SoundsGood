import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { Button } from './Button'
import { IconButton } from './IconButton'
import { SearchInput } from './SearchInput'
import { SegmentedControl } from './SegmentedControl'
import { Select } from './Select'
import { Toggle } from './Toggle'

describe('Button', () => {
  it('llama onClick y no lo hace cuando está deshabilitado', () => {
    const onClick = vi.fn()
    const { rerender } = render(<Button onClick={onClick}>Exportar</Button>)

    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(
      <Button onClick={onClick} disabled>
        Exportar
      </Button>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('es type="button" por defecto para no enviar formularios', () => {
    render(<Button>Usar</Button>)
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button')
  })
})

describe('IconButton', () => {
  it('usa label como nombre accesible y como tooltip', () => {
    render(<IconButton label="Deshacer" icon={<svg />} />)
    const button = screen.getByRole('button', { name: 'Deshacer' })
    expect(button).toHaveAttribute('title', 'Deshacer')
  })
})

describe('SearchInput', () => {
  it('reporta el texto escrito', () => {
    const onChange = vi.fn()
    render(<SearchInput value="" onChange={onChange} placeholder="Buscar audio" />)

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar audio' }), {
      target: { value: 'jazz' }
    })
    expect(onChange).toHaveBeenCalledWith('jazz')
  })
})

function Filter(): React.JSX.Element {
  const [value, setValue] = useState<'todos' | 'favoritos' | 'compartidos'>('todos')
  return (
    <SegmentedControl
      label="Filtro"
      value={value}
      onChange={setValue}
      options={[
        { value: 'todos', label: 'Todos' },
        { value: 'favoritos', label: 'Favoritos' },
        { value: 'compartidos', label: 'Compartidos' }
      ]}
    />
  )
}

describe('SegmentedControl', () => {
  it('marca la opción elegida al hacer clic', () => {
    render(<Filter />)

    expect(screen.getByRole('radio', { name: 'Todos' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Favoritos' }))
    expect(screen.getByRole('radio', { name: 'Favoritos' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Todos' })).toHaveAttribute('aria-checked', 'false')
  })

  it('se navega con las flechas y da la vuelta en los extremos', () => {
    render(<Filter />)
    const todos = screen.getByRole('radio', { name: 'Todos' })

    fireEvent.keyDown(todos, { key: 'ArrowLeft' })
    const compartidos = screen.getByRole('radio', { name: 'Compartidos' })
    expect(compartidos).toHaveAttribute('aria-checked', 'true')
    expect(compartidos).toHaveFocus()

    fireEvent.keyDown(compartidos, { key: 'ArrowRight' })
    expect(screen.getByRole('radio', { name: 'Todos' })).toHaveAttribute('aria-checked', 'true')
  })

  it('solo la opción elegida entra en el orden de tabulación', () => {
    render(<Filter />)
    expect(screen.getByRole('radio', { name: 'Todos' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('radio', { name: 'Favoritos' })).toHaveAttribute('tabindex', '-1')
  })
})

describe('Toggle', () => {
  it('cambia de estado y lo expone como switch', () => {
    const onChange = vi.fn()
    const { rerender } = render(<Toggle label="Autoguardado" checked={false} onChange={onChange} />)
    const toggle = screen.getByRole('switch', { name: 'Autoguardado' })

    expect(toggle).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(toggle)
    expect(onChange).toHaveBeenCalledWith(true)

    rerender(<Toggle label="Autoguardado" checked onChange={onChange} />)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
  })
})

describe('Select', () => {
  it('reporta la opción elegida', () => {
    const onChange = vi.fn()
    render(
      <Select
        label="Idioma"
        value="es-MX"
        onChange={onChange}
        options={[
          { value: 'es-MX', label: 'Español (México)' },
          { value: 'en-US', label: 'English (US)' }
        ]}
      />
    )

    const select = screen.getByRole('combobox', { name: 'Idioma' })
    expect(select).toHaveValue('es-MX')
    fireEvent.change(select, { target: { value: 'en-US' } })
    expect(onChange).toHaveBeenCalledWith('en-US')
  })
})
