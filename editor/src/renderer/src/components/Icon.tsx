export type IconName =
  | 'home' | 'folder' | 'grid' | 'puzzle' | 'settings' | 'plus' | 'book'
  | 'play' | 'help' | 'arrow' | 'search' | 'clock' | 'star' | 'list'
  | 'calendar' | 'audio' | 'file' | 'edit' | 'trash' | 'dots'

type IconProps = {
  name: IconName
  size?: number
  filled?: boolean
}

export function Icon({ name, size = 22, filled = false }: IconProps): React.JSX.Element {
  const paths: Record<IconName, React.JSX.Element> = {
    home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10.5V21h13V10.5M9.5 21v-6h5v6" /></>,
    folder: <path d="M3 6.5h6l2 2h10v10.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    puzzle: <path d="M9 3h6v4a2.5 2.5 0 1 0 4 2h2v6h-4a2.5 2.5 0 1 1-2 4v2H9v-4a2.5 2.5 0 1 1-4-2H3V9h4a2.5 2.5 0 1 1 2-4Z" />,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19 15.2 21 16l-2 3.5-1.7-1.3a8 8 0 0 1-2.6 1.5L14.4 22h-4.8l-.3-2.3a8 8 0 0 1-2.6-1.5L5 19.5 3 16l2-0.8a8 8 0 0 1 0-3L3 11.4 5 8l1.7 1.2a8 8 0 0 1 2.6-1.5L9.6 5h4.8l.3 2.7a8 8 0 0 1 2.6 1.5L19 8l2 3.4-2 .8a8 8 0 0 1 0 3Z" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    book: <><path d="M4 5.5A3.5 3.5 0 0 1 7.5 4H11v16H7.5A3.5 3.5 0 0 0 4 21.5Z" /><path d="M20 5.5A3.5 3.5 0 0 0 16.5 4H13v16h3.5a3.5 3.5 0 0 1 3.5 1.5Z" /></>,
    play: <><circle cx="12" cy="12" r="9" /><path d="m10 8 6 4-6 4Z" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.8 9a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.2.9-1.2 1.8M12 17h.01" /></>,
    arrow: <><path d="M5 12h14M14 7l5 5-5 5" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
    star: <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />,
    list: <><path d="M9 6h12M9 12h12M9 18h12" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18" /></>,
    audio: <><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" /></>,
    file: <><path d="M6 3h8l4 4v14H6Z" /><path d="M14 3v5h5" /></>,
    edit: <><path d="m4 20 4.5-1 10-10-3.5-3.5-10 10Z" /><path d="m13.5 7 3.5 3.5" /></>,
    trash: <><path d="M4 7h16M9 3h6l1 4H8ZM7 7l1 14h8l1-14M10 11v6M14 11v6" /></>,
    dots: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>
  }

  return (
    <svg aria-hidden="true" className="icon" fill={filled ? 'currentColor' : 'none'} height={size} viewBox="0 0 24 24" width={size}>
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">{paths[name]}</g>
    </svg>
  )
}
