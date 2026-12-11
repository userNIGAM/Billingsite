import { forwardRef, useEffect, useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../../utils/cn';
import NepaliDate from 'nepali-date-converter';
import { bsToAd, formatDualDate, todayBusinessDate } from '../../utils/date';

export interface FieldProps {
  label?: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** Label + control + hint/error wrapper shared by Input, Select, Textarea. */
export function Field({ label, htmlFor, hint, error, required, className, children }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {label && (
        <label htmlFor={htmlFor} className="text-xs font-semibold text-gray-700">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-gray-500">{hint}</p>
      ) : null}
    </div>
  );
}

const BASE_CONTROL =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 ' +
  'placeholder:text-gray-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 ' +
  'disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  showPasswordToggle?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, required, className, id, value, type, showPasswordToggle, ...rest },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [passwordVisible, setPasswordVisible] = useState(false);
  const isPassword = type === 'password';
  const inputType = isPassword && showPasswordToggle
    ? passwordVisible ? 'text' : 'password'
    : type;
  if (type === 'date') {
    return (
      <BSDateInput
        {...rest}
        ref={ref}
        label={label}
        hint={hint}
        error={error}
        required={required}
        className={className}
        value={value}
        onChange={rest.onChange}
      />
    );
  }
  return (
    <Field label={label} htmlFor={inputId} hint={hint} error={error} required={required} className={className}>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          type={inputType}
          required={required}
          aria-invalid={error ? true : undefined}
          className={cn(BASE_CONTROL, showPasswordToggle && isPassword && 'pr-10', error && 'border-red-500 focus:ring-red-100')}
          {...rest}
          value={value ?? ''}
        />
        {showPasswordToggle && isPassword ? (
          <button
            type="button"
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-gray-500 hover:text-gray-700"
            onClick={() => setPasswordVisible((visible) => !visible)}
            aria-label={passwordVisible ? 'Hide password' : 'Show password'}
            title={passwordVisible ? 'Hide password' : 'Show password'}
          >
            {passwordVisible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
          </button>
        ) : null}
      </div>
    </Field>
  );
});

function isBsDateStr(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    const parsed = new NepaliDate(value);
    return parsed.format('YYYY-MM-DD') === value;
  } catch {
    return false;
  }
}

const BSDateInput = forwardRef<HTMLInputElement, InputProps>(function BSDateInput(
  { label, hint, error, required, className, value, onChange, ...rest },
  ref
) {
  const current = typeof value === 'string' && isBsDateStr(value)
    ? value
    : todayBusinessDate();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(typeof value === 'string' ? value : '');
  const [cursor, setCursor] = useState(() => new NepaliDate(current));

  useEffect(() => {
    setDraft(typeof value === 'string' ? value : '');
    if (typeof value === 'string' && isBsDateStr(value)) {
      try { setCursor(new NepaliDate(value)); } catch { /* validation remains server-side */ }
    }
  }, [value]);

  const emit = (next: string) => {
    setDraft(next);
    onChange?.({ target: { value: next } } as React.ChangeEvent<HTMLInputElement>);
  };
  const year = cursor.getYear();
  const month = cursor.getMonth();
  const first = new NepaliDate(year, month, 1);
  const last = new NepaliDate(year, month + 1, 1);
  last.setDate(0);
  const days = Array.from({ length: last.getDate() }, (_, index) => index + 1);
  const blanks = Array.from({ length: first.getDay() });

  const selectedBs = isBsDateStr(draft) ? draft : null;
  let preview = '';
  if (selectedBs) {
    try { preview = formatDualDate(selectedBs); } catch { preview = ''; }
  }

  return (
    <Field
      label={label}
      hint={preview || hint || 'Bikram Sambat (BS) date (YYYY-MM-DD). English date shown for reference.'}
      error={error}
      required={required}
      className={className}
    >
      <div className="relative">
        <input
          {...rest}
          ref={ref}
          type="text"
          inputMode="numeric"
          value={draft}
          required={required}
          placeholder="YYYY-MM-DD (BS)"
          aria-invalid={error ? true : undefined}
          className={cn(BASE_CONTROL, error && 'border-red-500 focus:ring-red-100')}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (isBsDateStr(draft)) emit(draft);
          }}
          onFocus={() => setOpen(true)}
        />
        {open ? (
          <div className="absolute z-30 mt-1 w-72 rounded-lg border border-gray-200 bg-white p-3 shadow-lg">
            <div className="mb-2 flex items-center justify-between">
              <button type="button" className="px-2 text-gray-500" onClick={() => { const next = new NepaliDate(year, month - 1, 1); setCursor(next); }}>‹</button>
              <span className="text-sm font-semibold">{cursor.format('MMMM YYYY')} BS</span>
              <button type="button" className="px-2 text-gray-500" onClick={() => { const next = new NepaliDate(year, month + 1, 1); setCursor(next); }}>›</button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-gray-400">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => <span key={day}>{day}</span>)}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {blanks.map((_, index) => <span key={`blank-${index}`} />)}
              {days.map((day) => {
                const selected = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                return (
                  <button
                    key={selected}
                    type="button"
                    className={cn('rounded p-1 text-xs hover:bg-brand-50', draft === selected && 'bg-brand-600 text-white')}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => { emit(selected); setOpen(false); }}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <button type="button" className="text-xs text-brand-700" onClick={() => { emit(todayBusinessDate()); setOpen(false); }}>
                Today (BS)
              </button>
              {selectedBs ? <span className="text-[10px] text-gray-500">English: {(() => { try { return bsToAd(selectedBs); } catch { return ''; } })()}</span> : <span className="text-[10px] text-gray-400">Select BS date</span>}
            </div>
          </div>
        ) : null}
      </div>
    </Field>
  );
});

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, required, className, id, children, value, ...rest },
  ref
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <Field label={label} htmlFor={selectId} hint={hint} error={error} required={required} className={className}>
      <select
        ref={ref}
        id={selectId}
        required={required}
        aria-invalid={error ? true : undefined}
        className={cn(BASE_CONTROL, 'pr-8', error && 'border-red-500 focus:ring-red-100')}
        {...rest}
        value={value ?? ''}
      >
        {children}
      </select>
    </Field>
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, required, className, id, value, ...rest },
  ref
) {
  const autoId = useId();
  const textareaId = id ?? autoId;
  return (
    <Field label={label} htmlFor={textareaId} hint={hint} error={error} required={required} className={className}>
      <textarea
        ref={ref}
        id={textareaId}
        required={required}
        aria-invalid={error ? true : undefined}
        className={cn(BASE_CONTROL, 'min-h-[80px]', error && 'border-red-500 focus:ring-red-100')}
        {...rest}
        value={value ?? ''}
      />
    </Field>
  );
});
