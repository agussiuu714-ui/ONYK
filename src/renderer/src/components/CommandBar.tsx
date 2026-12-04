import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { CommandDefinition } from '../data/commands'
import { Icon } from './Icon'

interface CommandBarProps {
  commands: CommandDefinition[]
  inputRef: RefObject<HTMLInputElement | null>
  onRun: (commandId: string, raw: string) => void
}

export function CommandBar({ commands, inputRef, onRun }: CommandBarProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [commandSelected, setCommandSelected] = useState(false)
  const blurTimer = useRef<number | undefined>(undefined)

  const filtered = useMemo(() => {
    const normalized = query.trim().replace(/^\//, '').toLowerCase()
    if (!normalized) return commands
    return commands.filter((command) => {
      const haystack = [command.label, command.hint, ...command.keywords].join(' ').toLowerCase()
      return haystack.includes(normalized)
    })
  }, [commands, query])

  useEffect(() => {
    setActiveIndex(0)
    setCommandSelected(false)
  }, [query])

  useEffect(() => {
    return () => {
      if (blurTimer.current) window.clearTimeout(blurTimer.current)
    }
  }, [])

  const execute = (command: CommandDefinition): void => {
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
    onRun(command.id, command.label)
  }

  const submit = (): void => {
    const raw = query.trim()
    if (!raw) {
      setOpen(true)
      return
    }

    const command = filtered[activeIndex]
    const normalized = raw.replace(/^\//, '').toLowerCase()
    const exact =
      command !== undefined &&
      [command.label.toLowerCase(), ...command.keywords.map((keyword) => keyword.toLowerCase())]
        .some((value) => value === normalized)

    if (command && (raw.startsWith('/') || commandSelected || exact)) {
      execute(command)
      return
    }

    setQuery('')
    setOpen(false)
    onRun('unknown', raw)
  }

  return (
    <div className={`command-deck${open ? ' is-open' : ''}`}>
      <div className="command-deck__suggestions" role="presentation">
        {open ? (
          filtered.length > 0 ? (
            <ul className="command-list" role="listbox" id="command-list" aria-label="Available commands">
              {filtered.map((command, index) => (
                <li key={command.id} role="presentation">
                  <button
                    type="button"
                    id={`command-option-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`command-item${index === activeIndex ? ' is-active' : ''}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => {
                      setActiveIndex(index)
                      setCommandSelected(true)
                    }}
                    onClick={() => execute(command)}
                  >
                    <span className="command-item__icon">
                      <Icon name={command.icon} size={15} />
                    </span>
                    <span className="command-item__text">
                      <span className="command-item__label">{command.label}</span>
                      <span className="command-item__hint">{command.hint}</span>
                    </span>
                    <span className="command-item__key">↵</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="command-empty">
              <Icon name="info" size={15} />
              <span>
                No deck command matches <strong>“{query.trim()}”</strong>. Press Enter to ask ONYK
                in Neural Chat.
              </span>
            </div>
          )
        ) : null}
      </div>

      <div className="command-deck__field">
        <span className="command-deck__prefix" aria-hidden="true">
          <Icon name="terminal" size={16} />
          <span>DECK</span>
        </span>

        <input
          ref={inputRef}
          className="command-deck__input"
          type="text"
          value={query}
          placeholder="Ask ONYK anything… or type / for deck commands"
          aria-label="Command deck"
          aria-autocomplete="list"
          aria-controls="command-list"
          aria-expanded={open}
          aria-activedescendant={
            open && filtered.length > 0 ? `command-option-${activeIndex}` : undefined
          }
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            setCommandSelected(false)
          }}
          onFocus={() => {
            if (blurTimer.current) window.clearTimeout(blurTimer.current)
            setOpen(true)
          }}
          onBlur={() => {
            blurTimer.current = window.setTimeout(() => setOpen(false), 120)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setOpen(true)
              setCommandSelected(true)
              setActiveIndex((current) => Math.min(current + 1, Math.max(0, filtered.length - 1)))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setCommandSelected(true)
              setActiveIndex((current) => Math.max(current - 1, 0))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              submit()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              setOpen(false)
              inputRef.current?.blur()
            }
          }}
        />

        <span className="command-deck__shortcut" aria-hidden="true">
          <kbd>CTRL</kbd>
          <kbd>K</kbd>
        </span>
      </div>

      <div className="command-deck__meta">
        <span>
          <Icon name="shield" size={11} /> LOCAL COMMANDS · TEXT → NEURAL CHAT
        </span>
        <span className="command-deck__meta-hint">↑↓ SELECT · ENTER RUN · ESC CLOSE</span>
      </div>
    </div>
  )
}
