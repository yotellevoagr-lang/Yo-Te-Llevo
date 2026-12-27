"use client"

import * as React from "react"
import { es } from "date-fns/locale"
import { Calendar as CalendarIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Calendar, CalendarProps } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  formatDateMaskInput,
  formatDateToDdMmYyyy,
  isoStringToLocalDate,
  localDateToIsoString,
  parseMaskedDate,
} from "@/lib/date-input-utils"

export interface DatePickerProps extends Omit<CalendarProps, "mode" | "selected" | "onSelect" | "captionLayout"> {
  id?: string
  date?: Date | null
  setDate?: (date: Date | undefined) => void
  placeholder?: string
  className?: string
  captionLayout?: "label" | "buttons" | "dropdown" | "dropdown-buttons"
  fromYear?: number
  toYear?: number
  disabled?: boolean
}

export function DatePicker({
  id,
  date,
  setDate,
  placeholder,
  className,
  captionLayout = "dropdown-buttons",
  fromYear,
  toYear,
  disabled,
  ...props
}: DatePickerProps) {
  const isValidDate = date instanceof Date && !Number.isNaN(date.getTime())
  const formattedProp = isValidDate ? formatDateToDdMmYyyy(date) : ""

  const [inputValue, setInputValue] = React.useState<string>(formattedProp)
  const [hasError, setHasError] = React.useState<boolean>(false)
  const [open, setOpen] = React.useState<boolean>(false)
  const [calendarMonth, setCalendarMonth] = React.useState<Date | undefined>(
    isValidDate ? date : undefined
  )

  const effectiveFromYear = fromYear ?? 1900
  const effectiveToYear = toYear ?? new Date().getFullYear() + 30

  // Sync external `date` prop changes (e.g. loading an existing record or resetting form)
  React.useEffect(() => {
    setInputValue(formattedProp)
    setHasError(false)
    if (isValidDate && date) {
      setCalendarMonth(date)
    }
  }, [formattedProp, isValidDate, date])

  const handleCalendarSelect = (newDate: Date | undefined) => {
    if (setDate) {
      setDate(newDate)
    }
    if (newDate && !Number.isNaN(newDate.getTime())) {
      setInputValue(formatDateToDdMmYyyy(newDate))
      setCalendarMonth(newDate)
      setHasError(false)
    } else {
      setInputValue("")
      setHasError(false)
    }
    setOpen(false)
  }

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = formatDateMaskInput(e.target.value, inputValue)
    setInputValue(masked)

    const parsed = parseMaskedDate(masked, {
      fromYear: effectiveFromYear,
      toYear: effectiveToYear,
    })

    if (parsed.status === "empty") {
      setHasError(false)
      setDate?.(undefined)
      return
    }

    if (parsed.status === "valid" && parsed.date) {
      setHasError(false)
      setCalendarMonth(parsed.date)
      setDate?.(parsed.date)
      return
    }

    if (parsed.status === "invalid") {
      setHasError(true)
      return
    }

    // Incomplete input while typing: clear error until full or blurred
    setHasError(false)
  }

  const handleBlur = () => {
    const trimmed = inputValue.trim()
    if (!trimmed) {
      setHasError(false)
      return
    }
    const parsed = parseMaskedDate(trimmed, {
      fromYear: effectiveFromYear,
      toYear: effectiveToYear,
    })
    if (parsed.status === "valid" && parsed.date) {
      setInputValue(formatDateToDdMmYyyy(parsed.date))
      setHasError(false)
    } else {
      setHasError(true)
    }
  }

  const inputPlaceholder =
    placeholder && /dd\/mm/i.test(placeholder) ? placeholder : "dd/mm/aaaa"

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div
        className={cn(
          "relative flex items-center w-full h-10 rounded-md border border-input bg-background text-sm ring-offset-background transition-colors focus-within:outline-none focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
          hasError && "border-destructive focus-within:ring-destructive",
          disabled && "cursor-not-allowed opacity-50",
          className
        )}
      >
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          disabled={disabled}
          value={inputValue}
          onChange={handleTextChange}
          onBlur={handleBlur}
          placeholder={inputPlaceholder}
          aria-invalid={hasError}
          aria-label={placeholder || "Fecha en formato dd/mm/aaaa"}
          className="w-full h-full bg-transparent pl-3 pr-9 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed tabular-nums"
        />
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label="Abrir calendario"
            title="Seleccionar en calendario"
            className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
          >
            <CalendarIcon className="h-4 w-4" />
          </button>
        </PopoverTrigger>
      </div>
      <PopoverContent className="w-auto p-0" align="end">
        <Calendar
          mode="single"
          selected={isValidDate ? date : undefined}
          month={calendarMonth}
          onMonthChange={setCalendarMonth}
          onSelect={handleCalendarSelect}
          initialFocus
          locale={es}
          captionLayout={captionLayout === "label" ? "buttons" : captionLayout}
          fromYear={effectiveFromYear}
          toYear={effectiveToYear}
          {...props}
        />
      </PopoverContent>
    </Popover>
  )
}

export interface IsoDatePickerProps
  extends Omit<DatePickerProps, "date" | "setDate"> {
  value?: string
  onChange?: (isoDate: string) => void
}

/**
 * Drop-in replacement for `<Input type="date" />` that stores `"YYYY-MM-DD"` strings
 * while letting users type `dd/mm/aaaa` (with auto-inserted `/`) OR pick via the calendar icon.
 */
export function IsoDatePicker({ value, onChange, ...rest }: IsoDatePickerProps) {
  const parsedDate = React.useMemo(() => isoStringToLocalDate(value), [value])

  const handleSetDate = React.useCallback(
    (next: Date | undefined) => {
      onChange?.(localDateToIsoString(next))
    },
    [onChange]
  )

  return <DatePicker date={parsedDate} setDate={handleSetDate} {...rest} />
}
