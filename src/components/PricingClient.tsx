'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
import LinearProgress from '@mui/material/LinearProgress';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import LibraryMusicRoundedIcon from '@mui/icons-material/LibraryMusicRounded';
import CloudAccountControls from '@/components/CloudAccountControls';
import { ThemeToggle } from '@/components/ThemeToggle';

interface PricingPlan {
  id: string;
  name: string;
  slug: string;
  priceMonthlyCents: number;
  currency: string;
  storageLimitBytes: number;
  playlistLimit: number;
  description: string;
  features: string[];
  isPopular: boolean;
}

interface SessionUser {
  id: string;
  name: string;
  email: string;
}

interface SessionEntitlements {
  plan: PricingPlan;
  storageUsedBytes: number;
  playlistCount: number;
  currentPeriodEnd: number | null;
}

interface SessionData {
  user: SessionUser | null;
  entitlements: SessionEntitlements | null;
}

function formatPrice(cents: number, currency: string): string {
  const cur = (currency || 'USD').toUpperCase();
  const symbol = cur === 'INR' ? '₹ ' : cur === 'EUR' ? '€ ' : cur === 'GBP' ? '£ ' : cur === 'USD' ? '$ ' : `${cur} `;
  if (cents === 0) return `${symbol}0`;
  const amount = (cents / 100).toFixed(2).replace(/\.00$/, '');
  return `${symbol}${amount}`;
}

function getSongLimitLabel(plan: PricingPlan): string {
  const id = (plan.id || plan.slug || '').toLowerCase();
  if (id === 'pro') return '200 songs upload';
  if (id === 'plus') return '100 songs upload';
  return '20 songs upload';
}

function formatFeatureText(raw: string): string {
  const cleaned = raw
    .replace(/\s+in\s+Cloudflare\s+D1/gi, ' in the cloud')
    .replace(/\s+in\s+D1/gi, ' in the cloud')
    .replace(/Cloudflare\s+R2/gi, 'cloud')
    .replace(/Cloudflare\s+D1/gi, 'cloud')
    .replace(/deduplicated\s+R2\s+cloud\s+music\s+storage/gi, 'cloud song uploads')
    .replace(/deduplicated\s+R2\s+cloud\s+storage/gi, 'cloud song uploads')
    .replace(/from\s+R2/gi, 'from the cloud')
    .replace(/Priority\s+R2\s+streaming/gi, 'Priority cloud streaming')
    .replace(/100\s*MB\s+cloud\s+song\s+uploads/gi, 'Up to 20 songs upload')
    .replace(/10\s*GB\s+cloud\s+song\s+uploads/gi, '100 songs upload')
    .replace(/100\s*GB\s+cloud\s+song\s+uploads/gi, '200 songs upload')
    .replace(/Smart\s+SHA-256\s+dedup\s*\(shared\s+files\s+save\s+quota\)/gi, 'No duplicate uploads needed');
  return cleaned.replace(/\s{2,}/g, ' ').trim();
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${Math.round(bytes / 1024 ** 3)} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

export default function PricingClient({
  initialPlans,
  d1Configured,
  initialUser = null,
  initialEntitlements = null
}: {
  initialPlans: PricingPlan[];
  initialSource?: 'd1' | 'default';
  d1Configured: boolean;
  initialUser?: SessionUser | null;
  initialEntitlements?: SessionEntitlements | null;
}) {
  const [plans, setPlans] = useState<PricingPlan[]>(initialPlans);
  const [session, setSession] = useState<SessionData>({
    user: initialUser,
    entitlements: initialEntitlements
  });
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [toast, setToast] = useState<{ open: boolean; msg: string; severity: 'success' | 'error' | 'info' }>({
    open: false,
    msg: '',
    severity: 'info'
  });

  const refresh = useCallback(async () => {
    try {
      const [meRes, prRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' }),
        fetch('/api/pricing', { cache: 'no-store' })
      ]);
      const meData = (await meRes.json()) as SessionData;
      if (meRes.ok) {
        setSession({ user: meData.user || null, entitlements: meData.entitlements || null });
      }
      const prData = (await prRes.json()) as { ok?: boolean; plans?: PricingPlan[] };
      if (prData.ok && Array.isArray(prData.plans)) setPlans(prData.plans);
    } catch {
      // Keep current session/plans state
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Keep /pricing live-synced whenever the user logs in, signs up, or logs out in the header modal
  useEffect(() => {
    const onAuthChanged = () => {
      void refresh();
    };
    window.addEventListener('noappmusic:auth-changed', onAuthChanged);
    return () => window.removeEventListener('noappmusic:auth-changed', onAuthChanged);
  }, [refresh]);

  const openLoginModal = () => {
    window.dispatchEvent(new CustomEvent('noappmusic:open-auth', { detail: { tab: 'login' } }));
  };

  const handleSubscribe = async (plan: PricingPlan) => {
    // Check live session if client state is empty (prevents stale state race)
    let activeUser = session.user;
    if (!activeUser) {
      try {
        const meRes = await fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' });
        const meData = (await meRes.json()) as SessionData;
        if (meRes.ok && meData.user) {
          activeUser = meData.user;
          setSession({ user: meData.user, entitlements: meData.entitlements || null });
        }
      } catch { }
    }

    if (!activeUser) {
      openLoginModal();
      return;
    }

    setLoadingPlan(plan.id);
    try {
      const res = await fetch('/api/subscriptions/checkout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: plan.id })
      });
      if (res.status === 401) {
        openLoginModal();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; error?: string; payment?: { planName: string } };
      if (!res.ok || !data.ok) {
        setToast({ open: true, msg: data.error || 'Could not activate plan', severity: 'error' });
        return;
      }
      setToast({
        open: true,
        msg: `${data.payment?.planName || plan.name} plan activated!`,
        severity: 'success'
      });
      await refresh();
      window.dispatchEvent(new CustomEvent('noappmusic:auth-changed'));
    } catch {
      setToast({ open: true, msg: 'Checkout request failed', severity: 'error' });
    } finally {
      setLoadingPlan(null);
    }
  };

  const activePlanId = session.entitlements?.plan.id || null;
  const usedBytes = session.entitlements?.storageUsedBytes || 0;
  const limitBytes = session.entitlements?.plan.storageLimitBytes || 1;
  const usedPct = Math.min(100, Math.round((usedBytes / Math.max(1, limitBytes)) * 100));

  return (
    <Box
      data-os-scroll
      sx={{
        height: '100vh',
        width: '100%',
        overflowY: 'auto',
        bgcolor: 'background.default',
        color: 'text.primary'
      }}
    >
      {/* Persistent Top Header matching main app */}
      <header
        className="topbar select-none"
        role="banner"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          display: 'flex',
          justifyContent: 'space-between'
        }}
      >
        <div className="topbar-left flex items-center gap-3">
          <Link href="/" className="brand-btn" aria-label="NoAppMusic Home" style={{ textDecoration: 'none' }}>
            <img src="/image/logo.svg" alt="NoAppMusic" className="brand-logo" />
            <span className="brand-name">NoAppMusic</span>
          </Link>
        </div>

        <div className="topbar-right flex items-center gap-2">
          <Button
            component={Link}
            href="/"
            variant="outlined"
            color="inherit"
            size="small"
            startIcon={<ArrowBackRoundedIcon fontSize="small" />}
            sx={{ height: 36, borderColor: 'divider', borderRadius: '2px', px: 2, py: 0, fontSize: 12.5, lineHeight: 1 }}
          >
            Back to Player
          </Button>
          <ThemeToggle
            className="icon-btn"
            style={{
              border: '1px solid var(--rule-strong)',
              borderRadius: '2px'
            }}
          />
          <CloudAccountControls hidePricingLink />
        </div>
      </header>

      <Container maxWidth="lg" sx={{ py: { xs: 4, md: 6 } }}>
        {/* Hero */}
        <Stack spacing={1.5} sx={{ alignItems: 'center', textAlign: 'center', mb: 5 }}>
          <Typography
            variant="h1"
            sx={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              letterSpacing: '-0.04em',
              fontSize: { xs: 38, md: 64 },
              lineHeight: 0.98
            }}
          >
            Pricing
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 500, lineHeight: 1.5, fontSize: 17 }}>
            Local offline playback is free forever. Upgrade only for cloud playlist sync and song uploads.
          </Typography>
        </Stack>

        {session.user && session.entitlements && (
          <Card sx={{ mb: 4, border: '1px solid', borderColor: 'primary.main' }}>
            <CardContent sx={{ p: 3 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2.5}
                sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: 'space-between' }}
              >
                <Box>
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                    Active Plan
                  </Typography>
                  <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mt: 0.5 }}>
                    <Typography variant="h6" sx={{ fontWeight: 900 }}>
                      {session.entitlements.plan.name}
                    </Typography>
                    <Chip size="small" color="primary" label={session.user.email} />
                  </Stack>
                  {session.entitlements.currentPeriodEnd && (
                    <Typography variant="caption" color="text.secondary">
                      Current period ends {new Date(session.entitlements.currentPeriodEnd).toLocaleDateString()}
                    </Typography>
                  )}
                </Box>

                <Box sx={{ width: '100%', maxWidth: 300 }}>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.75 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                      Cloud Uploads Used
                    </Typography>
                    <Typography variant="caption" sx={{ fontWeight: 800 }}>
                      {formatBytes(usedBytes)} / {formatBytes(limitBytes)}
                    </Typography>
                  </Stack>
                  <LinearProgress variant="determinate" value={usedPct} sx={{ height: 8, borderRadius: 4 }} />
                </Box>
              </Stack>
            </CardContent>
          </Card>
        )}

        {/* Varied Plan Layout (Popular Plan Anchored in Main Color #e84118) */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '0.92fr 1.16fr 0.92fr' },
            gap: 2.5,
            alignItems: 'stretch'
          }}
        >
          {plans.map(plan => {
            const isActive = activePlanId === plan.id;
            const isFeatured = plan.isPopular;
            return (
              <Card
                key={plan.id}
                elevation={0}
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: '8px',
                  bgcolor: isFeatured ? 'primary.main' : 'background.paper',
                  color: isFeatured ? 'primary.contrastText' : 'text.primary',
                  border: '1px solid',
                  borderColor: isFeatured ? 'primary.main' : 'divider'
                }}
              >
                <CardContent sx={{ display: 'flex', flexDirection: 'column', flex: 1, p: 3.5 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                    <Typography variant="h5" sx={{ fontWeight: 700 }}>
                      {plan.name}
                    </Typography>
                    {isActive && (
                      <Chip
                        size="small"
                        label="Current"
                        variant="outlined"
                        sx={{
                          color: isFeatured ? '#fff' : 'primary.main',
                          borderColor: isFeatured ? 'rgba(255,255,255,0.6)' : 'primary.main'
                        }}
                      />
                    )}
                  </Stack>

                  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', mb: 1.5 }}>
                    <Typography variant="h3" sx={{ fontWeight: 700, letterSpacing: '-0.03em', fontSize: 48 }}>
                      {formatPrice(plan.priceMonthlyCents, plan.currency)}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ fontWeight: 500, color: isFeatured ? 'rgba(255,255,255,0.85)' : 'text.secondary' }}
                    >
                      /mo
                    </Typography>
                  </Stack>

                  <Typography
                    variant="body2"
                    sx={{ mb: 2.5, minHeight: 40, color: isFeatured ? 'rgba(255,255,255,0.9)' : 'text.secondary' }}
                  >
                    {plan.description}
                  </Typography>

                  <Divider sx={{ mb: 2.5, borderColor: isFeatured ? 'rgba(255,255,255,0.22)' : 'divider' }} />

                  <Stack spacing={1.25} sx={{ flex: 1, mb: 3.5 }}>
                    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                      <LibraryMusicRoundedIcon sx={{ fontSize: 18, color: isFeatured ? '#fff' : 'primary.main' }} />
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {getSongLimitLabel(plan)} · {plan.playlistLimit < 0 ? 'Unlimited' : plan.playlistLimit} playlists
                      </Typography>
                    </Stack>
                    {plan.features.map(feat => (
                      <Stack key={feat} direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
                        <CheckCircleRoundedIcon sx={{ fontSize: 18, mt: '1px', flexShrink: 0, color: isFeatured ? '#fff' : 'primary.main' }} />
                        <Typography variant="body2">{formatFeatureText(feat)}</Typography>
                      </Stack>
                    ))}
                  </Stack>

                  <Button
                    variant={isFeatured ? 'contained' : 'outlined'}
                    fullWidth
                    size="large"
                    disabled={isActive || loadingPlan === plan.id || !d1Configured}
                    onClick={() => void handleSubscribe(plan)}
                    sx={{
                      py: 1.35,
                      borderRadius: '6px',
                      ...(isFeatured
                        ? {
                            bgcolor: '#ffffff',
                            color: '#111318',
                            '&:hover': { bgcolor: '#f0f1f4' }
                          }
                        : {})
                    }}
                  >
                    {loadingPlan === plan.id ? (
                      <CircularProgress size={20} color="inherit" />
                    ) : isActive ? (
                      'Current Plan'
                    ) : plan.priceMonthlyCents === 0 ? (
                      'Select Free'
                    ) : (
                      `Choose ${plan.name}`
                    )}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </Box>

        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', textAlign: 'center', mt: 5, lineHeight: 1.6 }}
        >
          Cancel anytime. Local offline playback always stays free.
        </Typography>
      </Container>

      <Snackbar
        open={toast.open}
        autoHideDuration={4500}
        onClose={() => setToast(t => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast(t => ({ ...t, open: false }))}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </Box>
  );
}
