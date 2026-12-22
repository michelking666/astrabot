import {
  ArrowRight,
  ArrowLeft,
  MessageCircle,
  Check,
  ChevronDown,
  X,
  Copy,
  Download,
  Pencil,
  ExternalLink,
  FileText,
  Plus,
  PanelRight,
  Users,
  Upload,
  Clock,
  Send,
} from 'lucide-react'
const icons = {
  arrow: ArrowRight,
  back: ArrowLeft,
  chat: MessageCircle,
  checkMark: Check,
  chevronDown: ChevronDown,
  close: X,
  copy: Copy,
  download: Download,
  edit: Pencil,
  external: ExternalLink,
  file: FileText,
  plus: Plus,
  sidebar: PanelRight,
  team: Users,
  upload: Upload,
  clock: Clock,
  dispatch: Send,
}
export function Icon({ name, path, size = 17 }: { name?: keyof typeof icons; path?: string; size?: number }) {
  if (name) {
    const Glyph = icons[name]
    return <Glyph aria-hidden size={size} strokeWidth={1.8} />
  }
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  )
}
