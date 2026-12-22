"use client"

import * as React from "react"
import { es } from "date-fns/locale"
import { Calendar as CalendarIcon } from "lucide-react"
import { DateRange } from "react-day-picker"

import { cn } from "@/lib/utils"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  formatDateMaskInput,
  formatDateToDdMmYyyy,
  parseMaskedDate,
} from "@/lib/date-input-utils"

interface DateRangePickerProps extends React.HTMLAttributes<HTMLDivElement> {
  date: DateRange | undefined
  setDate: (date: DateRange | undefined) => void
}

export function DateRangePicker({
  className,
  date,
  setDate,
}: DateRangePickerProps) {
  const fromFormatted = formatDateToDdMmYyyy(date?.from)
  const toFormatted = formatDateToDdMmYyyy(date?.to)

  const [fromText, setFromText] = React.useState(fromFormatted)
  const [toText, setToText] = React.useState(toFormatted)
  const [fromErr, setFromErr] = React.useState(false)
  const [toErr, setToErr] = React.useState(false)
  const [open, setOpen] = React.useState(false)

  React.useEffect(() => {
    setFromText(fromFormatted)
    setFromErr(false)
  }, [fromFormatted])

  React.useEffect(() => {
    setToText(toFormatted)
    setToErr(false)
  }, [toFormatted])

  const handleFromChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = formatDateMaskInput(e.target.value, fromText)
    setFromText(masked)
    const parsed = parseMaskedDate(masked)
    if (parsed.status === "empty") {
      setFromErr(false)
      setDate(date?.to ? { from: undefined, to: date.to } : undefined)
    } else if (parsed.status === "valid" && parsed.date) {
      setFromErr(false)
      setDate({ from: parsed.date, to: date?.to })
    } else if (parsed.status === "invalid") {
      setFromErr(true)
    } else {
      setFromErr(false)
    }
  }

  const handleToChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = formatDateMaskInput(e.target.value, toText)
    setToText(masked)
    const parsed = parseMaskedDate(masked)
    if (parsed.status === "empty") {
      setToErr(false)
      setDate(date?.from ? { from: date.from, to: undefined } : undefined)
    } else if (parsed.status === "valid" && parsed.date) {
      setToErr(false)
      setDate({ from: date?.from, to: parsed.date })
    } else if (parsed.status === "invalid") {
      setToErr(true)
    } else {
      setToErr(false)
    }
  }

  return (
    <div className={cn("grid gap-2", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <div
          id="date"
          className={cn(
            "relative flex items-center h-10 w-full sm:w-[300px] rounded-md border border-input bg-background pl-2.5 pr-9 text-sm ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
            (fromErr || toErr) && "border-destructive focus-within:ring-destructive"
          )}
        >
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            value={fromText}
            onChange={handleFromChange}
            placeholder="dd/mm/aaaa"
            aria-label="Fecha desde (dd/mm/aaaa)"
            aria-invalid={fromErr}
            className="w-[96px] bg-transparent text-xs sm:text-sm placeholder:text-muted-foreground focus:outline-none tabular-nums"
          />
          <span className="px-1.5 text-muted-foreground select-none">-</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            value={toText}
            onChange={handleToChange}
            placeholder="dd/mm/aaaa"
            aria-label="Fecha hasta (dd/mm/aaaa)"
            aria-invalid={toErr}
            className="w-[96px] bg-transparent text-xs sm:text-sm placeholder:text-muted-foreground focus:outline-none tabular-nums"
          />
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Abrir calendario de rango"
              title="Seleccionar rango en calendario"
              className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <CalendarIcon className="h-4 w-4" />
            </button>
          </PopoverTrigger>
        </div>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            initialFocus
            mode="range"
            defaultMonth={date?.from}
            selected={date}
            onSelect={(range) => {
              setDate(range)
              if (range?.from && range?.to) {
                setOpen(false)
              }
            }}
            numberOfMonths={2}
            locale={es}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
