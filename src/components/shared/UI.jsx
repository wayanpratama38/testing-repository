// ─── Shared reusable UI primitives ─────────────────────────────────────────

export function Icon({ name, className = '', fill = false, size = 'md' }) {
  const sizes = { sm: 'text-[18px]', md: 'text-[22px]', lg: 'text-[28px]', xl: 'text-[36px]' }
  return (
    <span
      className={`material-symbols-rounded leading-none select-none ${fill ? 'icon-fill' : ''} ${sizes[size] || ''} ${className}`}
      aria-hidden="true"
    >
      {name}
    </span>
  )
}

export function Spinner({ size = 'sm', className = '' }) {
  const dim = size === 'sm' ? 'w-4 h-4' : size === 'md' ? 'w-6 h-6' : 'w-8 h-8'
  return (
    <div className={`${dim} rounded-full border-2 border-white/20 border-t-white animate-spin ${className}`} />
  )
}

export function Btn({ children, variant = 'primary', size = 'md', className = '', loading = false, ...props }) {
  const base = 'inline-flex items-center justify-center gap-2 font-semibold rounded-xl border transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none select-none'
  const sizes = {
    sm: 'px-3 py-1.5 text-xs rounded-lg',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-6 py-3 text-base',
  }
  const variants = {
    primary: 'bg-accent hover:bg-blue-600 text-white border-transparent hover:-translate-y-px hover:shadow-accent',
    ghost:   'bg-transparent text-txt2 border-border hover:border-accent hover:text-accent',
    danger:  'bg-danger/10 text-danger border-danger/30 hover:bg-danger hover:text-white',
    gold:    'bg-gold text-black border-transparent font-bold hover:bg-amber-600',
    purple:  'bg-purple/10 text-purple border-purple/30 hover:bg-purple hover:text-white',
    success: 'bg-success/10 text-success border-success/30 hover:bg-success hover:text-black',
    orange:  'bg-orange/10 text-orange border-orange/30 hover:bg-orange hover:text-white',
    dark:    'bg-surface2 text-txt border-border hover:border-border2',
    accent:  'bg-accent hover:bg-blue-600 text-white border-transparent hover:-translate-y-px hover:shadow-accent',
  }
  return (
    <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} disabled={loading || props.disabled} {...props}>
      {loading ? <Spinner size="sm" /> : children}
    </button>
  )
}

export function Input({ label, icon, error, className = '', ...props }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-xs font-semibold text-txt2 uppercase tracking-wide">{label}</label>}
      <div className="relative">
        {icon && <span className="material-symbols-rounded absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-txt3">{icon}</span>}
        <input className={`aq-input ${icon ? 'pl-10' : ''} ${error ? '!border-danger' : ''} ${className}`} {...props} />
      </div>
      {error && <p className="text-xs text-danger mt-0.5">{error}</p>}
    </div>
  )
}

export function Select({ label, icon, error, children, className = '', ...props }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-xs font-semibold text-txt2 uppercase tracking-wide">{label}</label>}
      <div className="relative">
        {icon && <span className="material-symbols-rounded absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-txt3 pointer-events-none">{icon}</span>}
        <select className={`aq-input ${icon ? 'pl-10' : ''} ${className}`} {...props}>
          {children}
        </select>
      </div>
      {error && <p className="text-xs text-danger mt-0.5">{error}</p>}
    </div>
  )
}

export function Textarea({ label, error, className = '', ...props }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-xs font-semibold text-txt2 uppercase tracking-wide">{label}</label>}
      <textarea className={`aq-input resize-y min-h-[110px] ${error ? '!border-danger' : ''} ${className}`} style={{ whiteSpace:'pre-wrap', fontFamily:'inherit', lineHeight:1.7 }} {...props} />
      {error && <p className="text-xs text-danger mt-0.5">{error}</p>}
    </div>
  )
}

// Card with shape variants for non-uniform look
export function Card({ children, shape = 'default', className = '', ...props }) {
  const shapes = {
    default:  'rounded-xl',
    sharp:    'rounded-lg',
    rounder:  'rounded-2xl',
    pill:     'rounded-3xl',
    asymmetric: 'rounded-tl-2xl rounded-br-2xl rounded-tr-lg rounded-bl-lg',
  }
  return (
    <div className={`bg-surface border border-border ${shapes[shape]} p-5 ${className}`} {...props}>
      {children}
    </div>
  )
}

export function Badge({ children, variant = 'default', className = '' }) {
  const variants = {
    default: 'bg-surface2 text-txt2 border-border',
    accent:  'bg-accent text-white border-accent',
    success: 'bg-success/10 text-success border-success/30',
    danger:  'bg-danger/10 text-danger border-danger/30',
    gold:    'bg-gold text-white border-gold',
    purple:  'bg-purple text-white border-purple',
    cyan:    'bg-[#0891b2] text-white border-[#0891b2]',
  }
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${variants[variant]} ${className}`}>
      {children}
    </span>
  )
}

export function Modal({ open, onClose, title, children, maxWidth = 'max-w-lg' }) {
  if (!open) return null
  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal-box ${maxWidth} w-full`}>
        {title && (
          <div className="flex items-center justify-between mb-5" style={{ flexShrink: 0 }}>
            <h3 className="text-lg font-bold">{title}</h3>
            {onClose && (
              <button onClick={onClose} className="text-txt3 hover:text-txt transition-colors p-1 rounded-lg hover:bg-surface2">
                <Icon name="close" size="md" />
              </button>
            )}
          </div>
        )}
        <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', minHeight: 0 }}>
          {children}
        </div>
      </div>
    </div>
  )
}

export function EmptyState({ icon, title, desc, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 gap-3 text-center">
      <span className="material-symbols-rounded text-[56px] text-txt3">{icon || 'inbox'}</span>
      <p className="font-semibold text-txt2">{title || 'Tidak ada data'}</p>
      {desc && <p className="text-sm text-txt3 max-w-xs">{desc}</p>}
      {action}
    </div>
  )
}

export function SectionHeader({ title, right, className = '' }) {
  return (
    <div className={`flex items-center justify-between gap-4 mb-4 flex-wrap ${className}`}>
      <h3 className="text-[11px] font-black uppercase tracking-[1.5px] text-txt2">{title}</h3>
      {right}
    </div>
  )
}
