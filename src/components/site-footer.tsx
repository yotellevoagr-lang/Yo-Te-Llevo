"use client"

import Link from "next/link"
import { Logo } from "./logo"
import { Instagram, Facebook, Phone, Mail, MapPin, Compass, Globe, ShieldCheck, ArrowUpRight } from "lucide-react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import type { GeneralSettings } from "@/lib/types"
import { usePWAInstall } from "@/hooks/use-pwa-install"

const WhatsAppIcon = () => (
  <svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-.88-.436-1.017-.486-.137-.05-.282-.075-.427.05-.145.122-.458.583-.563.708-.104.122-.208.147-.386.022-.178-.122-1.072-.368-2.04-1.25-.76-.695-1.27-1.558-1.417-1.823-.145-.265-.015-.422.104-.563.102-.125.232-.208.335-.308.102-.1.153-.175.231-.285.078-.11.038-.213-.015-.335-.053-.125-.478-1.153-.655-1.578-.172-.423-.348-.368-.478-.368h-.137c-.137 0-.358.05-.535.25-.178.2-.655.633-.655 1.538 0 .903.67 1.785.764 1.908.096.123 1.303 2.083 3.25 2.873.432.178.765.285 1.026.368.423.137.804.113.972.05.19-.075.583-.242.667-.478.083-.23.083-.448.058-.478-.025-.03-.149-.075-.323-.15z" />
    <path d="M12.002 2.002c-5.522 0-9.998 4.476-9.998 9.998 0 1.758.455 3.42 1.258 4.896L2 22l5.244-1.378c1.42.758 3.036 1.18 4.756 1.18 5.522 0 9.998-4.476 9.998-9.998s-4.476-9.998-9.998-9.998zm0 18.156c-1.603 0-3.14-.38-4.502-1.078l-.322-.192-3.35 1.042 1.058-3.264-.213-.342c-.75-1.205-1.153-2.61-1.153-4.088 0-4.524 3.67-8.198 8.198-8.198 4.524 0 8.198 3.674 8.198 8.198s-3.674 8.198-8.198 8.198z" />
  </svg>
)

export function SiteFooter() {
  const { t } = useTranslation()
  const { mounted: pwaMounted, showDownloadSection } = usePWAInstall()
  const [settings, setSettings] = useState<GeneralSettings | null>(null)

  useEffect(() => {
    const cached = localStorage.getItem('ytl_general_settings')
    if (cached) {
      try { setSettings(JSON.parse(cached)) } catch {}
    }
    const handler = () => {
      const updated = localStorage.getItem('ytl_general_settings')
      if (updated) try { setSettings(JSON.parse(updated)) } catch {}
    }
    window.addEventListener('storage', handler)
    return () => window.removeEventListener('storage', handler)
  }, [])

  const instagram = settings?.contact?.instagram
  const facebook = settings?.contact?.facebook
  const whatsapp = settings?.mainWhatsappNumber || settings?.contact?.phone
  const email = settings?.contact?.email
  const phone = settings?.contact?.phone
  const address = settings?.contact?.address

  const whatsappLink = whatsapp
    ? `https://wa.me/${whatsapp.replace(/\D/g, '')}`
    : null

  return (
    <footer className="relative bg-card border-t border-border/80 w-full mt-auto overflow-hidden pb-20 md:pb-0">
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-gradient-to-r from-transparent via-primary/65 to-transparent"
      />
      <div className="container px-4 md:px-6 py-14 md:py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">

          {/* Brand Column */}
          <div className="space-y-4">
            <Logo />
            <p className="text-sm text-muted-foreground leading-relaxed max-w-xs">
              {t('footer.tagline')}
            </p>
            <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
              <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
              <span>{t('footer.trust_badge')}</span>
            </div>
            {(instagram || facebook || whatsappLink) && (
              <div className="flex items-center gap-2.5 pt-2">
                {instagram && (
                  <a
                    href={instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram"
                    className="w-9 h-9 rounded-xl bg-muted/60 border border-border/70 flex items-center justify-center text-muted-foreground hover:text-[#E1306C] hover:border-[#E1306C]/50 hover:bg-[#E1306C]/10 transition-colors"
                  >
                    <Instagram className="w-4 h-4" />
                  </a>
                )}
                {facebook && (
                  <a
                    href={facebook}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Facebook"
                    className="w-9 h-9 rounded-xl bg-muted/60 border border-border/70 flex items-center justify-center text-muted-foreground hover:text-[#1877F2] hover:border-[#1877F2]/50 hover:bg-[#1877F2]/10 transition-colors"
                  >
                    <Facebook className="w-4 h-4" />
                  </a>
                )}
                {whatsappLink && (
                  <a
                    href={whatsappLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="WhatsApp"
                    className="w-9 h-9 rounded-xl bg-muted/60 border border-border/70 flex items-center justify-center text-muted-foreground hover:text-[#25D366] hover:border-[#25D366]/50 hover:bg-[#25D366]/10 transition-colors"
                  >
                    <WhatsAppIcon />
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Categories Column */}
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-foreground">{t('footer.categories_title')}</h3>
            <ul className="space-y-2.5">
              <li>
                <Link href="/tours" prefetch={false} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors">
                  <span>{t('footer.all_trips')}</span>
                </Link>
              </li>
              <li>
                <Link href="/tours?category=miniturismo" prefetch={false} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors">
                  <Compass className="w-3.5 h-3.5 text-primary/80" />
                  <span>{t('footer.cat_miniturismo')}</span>
                </Link>
              </li>
              <li>
                <Link href="/tours?category=nacional" prefetch={false} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors">
                  <MapPin className="w-3.5 h-3.5 text-primary/80" />
                  <span>{t('footer.cat_nacional')}</span>
                </Link>
              </li>
              <li>
                <Link href="/tours?category=internacional" prefetch={false} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors">
                  <Globe className="w-3.5 h-3.5 text-primary/80" />
                  <span>{t('footer.cat_internacional')}</span>
                </Link>
              </li>
            </ul>
          </div>

          {/* Navigation Column */}
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-foreground">{t('footer.nav_title')}</h3>
            <ul className="space-y-2.5">
              {[
                { href: '/', label: t('footer.nav_home') },
                { href: '/tours', label: t('footer.nav_catalog') },
                { href: '/flyers', label: t('footer.nav_flyers') },
                { href: '/prepare-trip', label: t('footer.nav_prepare_trip', { defaultValue: 'Prepará tu Viaje' }) },
                ...(!pwaMounted || showDownloadSection ? [{ href: '/download', label: t('footer.nav_download', { defaultValue: 'Descargar App' }) }] : []),
                { href: '/contact', label: t('footer.nav_contact') },
                { href: '/login', label: t('footer.nav_login') },
              ].map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    prefetch={false}
                    className="text-sm text-muted-foreground hover:text-primary transition-colors"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Column */}
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-foreground">{t('footer.support_title')}</h3>
            {(phone || email || address || whatsapp) ? (
              <ul className="space-y-2.5">
                {phone && (
                  <li className="flex items-start gap-2.5 text-sm text-muted-foreground">
                    <Phone className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>{phone}</span>
                  </li>
                )}
                {whatsappLink && (
                  <li>
                    <a
                      href={whatsappLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
                    >
                      <span className="text-primary"><WhatsAppIcon /></span>
                      <span>{t('footer.whatsapp_cta')}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  </li>
                )}
                {email && (
                  <li className="flex items-start gap-2.5 text-sm text-muted-foreground">
                    <Mail className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span className="break-all">{email}</span>
                  </li>
                )}
                {address && (
                  <li className="flex items-start gap-2.5 text-sm text-muted-foreground">
                    <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>{address}</span>
                  </li>
                )}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground leading-relaxed">
                {t('footer.fallback_prefix')}{" "}
                <Link href="/contact" className="text-primary font-medium hover:underline">
                  {t('footer.fallback_link')}
                </Link>{" "}
                {t('footer.fallback_suffix')}
              </p>
            )}
          </div>

        </div>
      </div>

      <div className="border-t border-border/70 bg-muted/20">
        <div className="container px-4 md:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} YO TE LLEVO. {t('footer.rights')}
          </p>
          <nav className="flex flex-wrap items-center justify-center gap-4 sm:gap-5">
            <Link href="/terms" className="text-xs text-muted-foreground hover:text-primary transition-colors whitespace-nowrap" prefetch={false}>
              {t('footer.terms')}
            </Link>
            <Link href="/privacy" className="text-xs text-muted-foreground hover:text-primary transition-colors whitespace-nowrap" prefetch={false}>
              {t('footer.privacy')}
            </Link>
            <Link href="/cookies" className="text-xs text-muted-foreground hover:text-primary transition-colors whitespace-nowrap" prefetch={false}>
              {t('footer.cookies')}
            </Link>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('ytl-open-cookie-settings'));
                }
              }}
              className="text-xs text-muted-foreground hover:text-primary transition-colors whitespace-nowrap"
            >
              {t('footer.cookie_settings')}
            </button>
          </nav>
        </div>
      </div>
    </footer>
  )
}
