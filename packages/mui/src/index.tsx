"use client";

import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LockIcon from "@mui/icons-material/Lock";
import RedeemIcon from "@mui/icons-material/Redeem";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  CardMedia,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  LinearProgress,
  List,
  ListItem,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { UseAdminRallyEditorReturn } from "@stamprally/admin-ui";
import {
  AvailabilityEditor,
  formatDateTimeLocal,
  parseDateTimeLocal,
  useAdminRallyEditor,
} from "@stamprally/admin-ui";

import type {
  AdminRallyConfig,
  AvailabilityResult,
  AvailabilityStatus,
  AvailabilitySuggestionMode,
  CheckInCondition,
  ClaimOptions,
  ClaimResult,
  GeoCoordinates,
  LocaleDictionary,
  LocalizedText,
  NextSpotStrategy,
  NextSpotSuggestion,
  PublicRallyConfig,
  PublicReward,
  PublicSpotItem,
  Reward,
  RewardProgress,
  RewardState,
  SheetTheme,
  SpotItem,
  SpotStatus,
  StampRallyProgress,
  StampRallyState,
  SupportedLocale,
} from "@stamprally/core";
import {
  analyzeRallyExperience,
  calculateProgress,
  calculateRewardProgress,
  DEFAULT_SHEET_THEME,
  evaluateRallyAvailability,
  evaluateSpotAvailability,
  evaluateSpotStatus,
  getNextSpotSuggestions,
  getRewardAvailability,
  resolveLocalizedText,
  updateLocalizedField,
  validateLocalizationCompleteness,
} from "@stamprally/core";
import type { UseStampRallyReturn, UseStampRallySyncState } from "@stamprally/react";
import type { ChangeEvent, ElementType, ReactNode, SyntheticEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { CheckInCondition as MuiCheckInCondition } from "./CheckInCondition.js";
import type { MuiCompletionPanelProps } from "./CompletionPanel.js";
import { MuiCompletionPanel } from "./CompletionPanel.js";
import { resolveMuiLabel } from "./locales.js";
import type { MuiNextActionPanelProps } from "./NextActionPanel.js";
import { MuiNextActionPanel } from "./NextActionPanel.js";

export type { MuiAccountBackupBannerProps } from "./AccountBackupBanner.js";
export { MuiAccountBackupBanner } from "./AccountBackupBanner.js";
export type { MuiCloudSyncButtonProps } from "./CloudSyncButton.js";
export { MuiCloudSyncButton } from "./CloudSyncButton.js";
export type { MuiCompletionPanelProps } from "./CompletionPanel.js";
export { MuiCompletionPanel as CompletionPanel } from "./CompletionPanel.js";
export type { MuiGpsProximityMeterProps } from "./GpsProximityMeter.js";
export {
  MuiGpsProximityMeter,
  MuiGpsProximityMeter as GpsProximityMeter,
} from "./GpsProximityMeter.js";
export type { BuiltInMuiLocale } from "./locales.js";
export { DEFAULT_MUI_DICTIONARY, MUI_DICTIONARIES } from "./locales.js";
export type { MuiNextActionPanelProps } from "./NextActionPanel.js";
export { MuiNextActionPanel as NextActionPanel } from "./NextActionPanel.js";
export type { MuiStaffRedemptionViewProps } from "./StaffRedemptionView.js";
export {
  MuiStaffRedemptionView,
  MuiStaffRedemptionView as StaffRedemptionView,
} from "./StaffRedemptionView.js";

export type MuiSlot = ElementType;
export type MuiSlotProps = Readonly<Record<string, Record<string, unknown> | undefined>>;
export type MuiSx = SxProps<Theme>;

export type MuiRallyAdapter = Pick<
  UseStampRallyReturn,
  | "config"
  | "state"
  | "isLoading"
  | "error"
  | "onCheckIn"
  | "onClaimReward"
  | "onSync"
  | "syncState"
> & {
  readonly subscribe?: (listener: (state: StampRallyState) => void) => () => void;
};

export interface MuiSpotCardProps<TLocale extends string = SupportedLocale> {
  readonly spot: PublicSpotItem<TLocale>;
  readonly state: StampRallyState;
  readonly status: SpotStatus;
  readonly availabilityStatus?: AvailabilityStatus;
  readonly availability?: AvailabilityResult;
  readonly prerequisiteNames?: ReadonlyArray<string>;
  readonly locale: TLocale;
  readonly dictionary?: LocaleDictionary<TLocale>;
  readonly onCheckIn?: (spotId: string, proof: unknown) => unknown;
  readonly sx?: MuiSx;
  readonly slots?: {
    readonly root?: MuiSlot;
    readonly media?: MuiSlot;
    readonly content?: MuiSlot;
    readonly actions?: MuiSlot;
    readonly statusIcon?: MuiSlot;
    readonly button?: MuiSlot;
  };
  readonly slotProps?: MuiSlotProps;
}

export interface MuiSpotGridProps<TLocale extends string = SupportedLocale> {
  readonly spots: ReadonlyArray<PublicSpotItem<TLocale>>;
  readonly state: StampRallyState;
  readonly verifyingSpotId?: string;
  readonly availabilityNow?: string;
  readonly rallyAvailabilityStatus?: AvailabilityStatus;
  readonly locale?: TLocale;
  readonly dictionary?: LocaleDictionary<TLocale>;
  readonly onCheckIn?: (spotId: string, proof: unknown) => unknown;
  readonly sx?: MuiSx;
  readonly slots?: { readonly root?: MuiSlot; readonly item?: MuiSlot };
  readonly slotProps?: MuiSlotProps;
  readonly renderSpotCard?: (props: MuiSpotCardProps<TLocale>) => ReactNode;
}

export interface MuiRewardCardProps<TLocale extends string = SupportedLocale> {
  readonly reward: PublicReward<TLocale>;
  readonly state?: RewardState;
  readonly progress?: RewardProgress;
  readonly missingSpotNames?: ReadonlyArray<string>;
  readonly inventory?: StampRallyState["inventory"];
  readonly locale: TLocale;
  readonly dictionary?: LocaleDictionary<TLocale>;
  readonly onView?: (rewardId: string) => unknown;
  readonly onClaim?: (rewardId: string, options?: ClaimOptions) => unknown;
  readonly sx?: MuiSx;
  readonly slots?: {
    readonly root?: MuiSlot;
    readonly content?: MuiSlot;
    readonly actions?: MuiSlot;
    readonly dialog?: MuiSlot;
    readonly button?: MuiSlot;
  };
  readonly slotProps?: MuiSlotProps;
}

export interface MuiRewardListProps<TLocale extends string = SupportedLocale> {
  readonly rewards: ReadonlyArray<PublicReward<TLocale>>;
  readonly config?: PublicRallyConfig<TLocale>;
  readonly state: StampRallyState;
  readonly locale?: TLocale;
  readonly dictionary?: LocaleDictionary<TLocale>;
  readonly onView?: (rewardId: string) => unknown;
  readonly onClaim?: (rewardId: string, options?: ClaimOptions) => unknown;
  readonly sx?: MuiSx;
  readonly slots?: { readonly root?: MuiSlot; readonly item?: MuiSlot };
  readonly slotProps?: MuiSlotProps;
  readonly renderRewardCard?: (props: MuiRewardCardProps<TLocale>) => ReactNode;
}

export interface MuiSyncStatusBannerProps {
  readonly status: Pick<UseStampRallySyncState, "isSyncing" | "pendingCount" | "rejectedHistory">;
  readonly locale?: string;
  readonly dictionary?: LocaleDictionary<string>;
  readonly sx?: MuiSx;
  readonly autoHideDuration?: number | null;
  readonly slots?: { readonly snackbar?: MuiSlot; readonly alert?: MuiSlot };
  readonly slotProps?: MuiSlotProps;
}

export interface MuiRallyViewerProps<TLocale extends string = SupportedLocale> {
  readonly config?: PublicRallyConfig<TLocale>;
  readonly adapter?: MuiRallyAdapter;
  readonly locale?: TLocale;
  readonly dictionary?: LocaleDictionary<TLocale>;
  readonly sx?: MuiSx;
  readonly showSyncStatus?: boolean;
  readonly slots?: {
    readonly root?: MuiSlot;
    readonly header?: MuiSlot;
    readonly progress?: MuiSlot;
    readonly spotGrid?: MuiSlot;
    readonly rewardList?: MuiSlot;
    readonly syncStatusBanner?: MuiSlot;
  };
  readonly slotProps?: MuiSlotProps;
  readonly renderSpotCard?: (props: MuiSpotCardProps<TLocale>) => ReactNode;
  readonly renderRewardCard?: (props: MuiRewardCardProps<TLocale>) => ReactNode;
  readonly onStampStamped?: (spot: SpotItem<TLocale>) => void;
  readonly renderNextAction?: (props: MuiNextActionPanelProps<TLocale>) => ReactNode;
  readonly renderCompletion?: (props: MuiCompletionPanelProps<TLocale>) => ReactNode;
  readonly nextAction?: {
    readonly enabled?: boolean;
    readonly strategy?: NextSpotStrategy;
    readonly rewardId?: string;
    readonly availability?: AvailabilitySuggestionMode;
    readonly now?: string;
    readonly maxSuggestions?: number;
    readonly currentLocation?: GeoCoordinates;
  };
  readonly onNavigate?: (spot: PublicSpotItem<TLocale>, suggestion: NextSpotSuggestion) => void;
  readonly onViewReward?: (rewardId: string) => void;
  readonly onCompleted?: (progress: StampRallyProgress, state: StampRallyState) => void;
}

export interface MuiLocalizationSplitPreviewProps<
  TLocale extends string = SupportedLocale,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly config: AdminRallyConfig<TLocale, TMeta>;
  readonly locales: ReadonlyArray<TLocale>;
  readonly onChange?: (config: AdminRallyConfig<TLocale, TMeta>) => void;
  readonly dictionary?: LocaleDictionary<TLocale>;
}

export function MuiLocalizationSplitPreview<
  TLocale extends string = SupportedLocale,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
>({
  config,
  locales,
  onChange,
  dictionary,
}: MuiLocalizationSplitPreviewProps<TLocale, TMeta>): ReactNode {
  const warnings = validateLocalizationCompleteness(config, locales);
  const columns = Math.max(1, Math.min(4, locales.length));
  const labelLocale = locales[0] ?? ("en" as TLocale);
  const label = (key: string, fallback: string): string =>
    dictionary?.[labelLocale]?.[key] ?? fallback;
  const update = (
    spotId: string,
    locale: TLocale,
    field: "name" | "description" | "hint",
    value: string,
  ): void => {
    if (onChange === undefined) return;
    onChange({
      ...config,
      spots: config.spots.map((spot) =>
        spot.id === spotId
          ? { ...spot, [field]: updateLocalizedField(spot[field], locale, value) }
          : spot,
      ),
    });
  };
  return (
    <Stack spacing={2} aria-label={label("localizationPreview", "Localization preview")}>
      <Typography variant="h5" component="h2">
        {label("localizationPreview", "Localization preview")}
      </Typography>
      {warnings.length > 0 && (
        <Alert severity="warning">{warnings.length} translation(s) need attention.</Alert>
      )}
      {config.spots.map((spot) => (
        <Box key={spot.id}>
          <Typography variant="subtitle1">{spot.id}</Typography>
          <Box
            sx={{
              display: "grid",
              gap: 1,
              gridTemplateColumns: { xs: "1fr", md: `repeat(${columns}, minmax(0, 1fr))` },
            }}
          >
            {locales.map((locale) => (
              <Stack key={`${spot.id}-${locale}`} spacing={1}>
                <Typography variant="caption">{locale}</Typography>
                {(["name", "description", "hint"] as const).map((field) => (
                  <TextField
                    key={field}
                    size="small"
                    label={field}
                    value={localized(spot[field], locale)}
                    disabled={onChange === undefined}
                    onChange={(event) => update(spot.id, locale, field, event.target.value)}
                  />
                ))}
              </Stack>
            ))}
          </Box>
        </Box>
      ))}
    </Stack>
  );
}

function localized<TLocale extends string>(
  value: LocalizedText<TLocale> | undefined,
  locale: TLocale,
) {
  return resolveLocalizedText(value ?? "", locale);
}

function muiLabel<TLocale extends string>(
  dictionary: LocaleDictionary<TLocale> | undefined,
  locale: TLocale,
  key: string,
  fallback: string,
): string {
  return resolveMuiLabel(dictionary, locale, key, fallback);
}

function defaultState(rallyId: string): StampRallyState {
  return { rallyId, userId: null, records: [], rewards: [], updatedAt: "" };
}

export function MuiSpotCard<TLocale extends string = SupportedLocale>({
  spot,
  state,
  status,
  availabilityStatus,
  availability,
  prerequisiteNames,
  locale,
  dictionary,
  onCheckIn,
  sx,
  slots,
  slotProps,
}: MuiSpotCardProps<TLocale>): ReactNode {
  const Root = slots?.root ?? Card;
  const Media = slots?.media ?? CardMedia;
  const Content = slots?.content ?? CardContent;
  const Actions = slots?.actions ?? CardActions;
  const StatusIcon = slots?.statusIcon;
  const ButtonSlot = slots?.button ?? Button;
  const locked = status === "LOCKED";
  const claimed = status === "CLAIMED";
  const verifying = status === "VERIFYING";
  const rootProps = slotProps?.root ?? {};
  const mediaProps = slotProps?.media ?? {};
  const contentProps = slotProps?.content ?? {};
  const actionsProps = slotProps?.actions ?? {};
  const buttonProps = slotProps?.button ?? {};
  const defaultIcon = locked ? <LockIcon /> : claimed ? <CheckCircleIcon /> : null;
  const icon =
    StatusIcon === undefined ? defaultIcon : <StatusIcon {...(slotProps?.statusIcon ?? {})} />;
  return (
    <Root
      {...rootProps}
      sx={sx}
      data-status={status}
      data-spot-id={spot.id}
      tabIndex={-1}
      role="group"
      aria-label={localized(spot.name, locale)}
      aria-disabled={locked || (availabilityStatus !== undefined && availabilityStatus !== "OPEN")}
      variant="outlined"
      data-stamp-count={state.records.length}
    >
      {spot.imageUrl !== undefined && (
        <Media {...mediaProps} component="img" image={spot.imageUrl} alt="" />
      )}
      <Content {...contentProps}>
        <Stack direction="row" spacing={1} alignItems="center">
          {icon}
          <Typography variant="h6" component="h3">
            {localized(spot.name, locale)}
          </Typography>
        </Stack>
        {spot.description !== undefined && (
          <Typography color="text.secondary">{localized(spot.description, locale)}</Typography>
        )}
        {availabilityStatus !== undefined && (
          <Typography role="status">
            {muiLabel(
              dictionary,
              locale,
              `availability.${availabilityStatus.toLowerCase()}`,
              availabilityStatus,
            )}
          </Typography>
        )}
        {availability?.status === "CLOSED" && availability.nextOpening !== undefined && (
          <Typography>
            {muiLabel(
              dictionary,
              locale,
              "availability.nextOpening",
              "Next opening: {date} {time} ({timezone})",
            )
              .replace("{date}", availability.nextOpening.date)
              .replace("{time}", availability.nextOpening.opensAt)
              .replace("{timezone}", spot.availability?.timezone ?? "UTC")}
          </Typography>
        )}
        {spot.hint !== undefined && (
          <Typography variant="body2">{localized(spot.hint, locale)}</Typography>
        )}
        <Chip
          size="small"
          label={muiLabel(dictionary, locale, `status.${status.toLowerCase()}`, status)}
          color={claimed ? "success" : locked ? "default" : "primary"}
        />
        {locked && (
          <Typography role="status">
            {muiLabel(
              dictionary,
              locale,
              prerequisiteNames === undefined || prerequisiteNames.length === 0
                ? "prerequisitesNotMet"
                : "lockedPrerequisites",
              prerequisiteNames === undefined || prerequisiteNames.length === 0
                ? "Complete the prerequisite spots before checking in."
                : "Complete {spots} to unlock this spot.",
            ).replace("{spots}", prerequisiteNames?.join(", ") ?? "")}
          </Typography>
        )}
      </Content>
      <Actions {...actionsProps}>
        {spot.conditions.length > 0 && !claimed && !locked ? (
          <Stack spacing={2} sx={{ width: "100%" }}>
            {spot.conditions.map((condition) => (
              <MuiCheckInCondition
                key={JSON.stringify(condition)}
                condition={condition}
                disabled={
                  verifying ||
                  (availabilityStatus !== undefined && availabilityStatus !== "OPEN") ||
                  onCheckIn === undefined
                }
                locale={locale}
                {...(dictionary === undefined ? {} : { dictionary })}
                onSubmit={(proof) => onCheckIn?.(spot.id, proof)}
              />
            ))}
          </Stack>
        ) : (
          <ButtonSlot
            {...buttonProps}
            variant={claimed ? "outlined" : "contained"}
            disabled={
              locked ||
              claimed ||
              verifying ||
              (availabilityStatus !== undefined && availabilityStatus !== "OPEN") ||
              onCheckIn === undefined
            }
            startIcon={verifying ? <CircularProgress size={16} /> : undefined}
            onClick={() => void onCheckIn?.(spot.id, undefined)}
          >
            {verifying
              ? muiLabel(dictionary, locale, "verifying", "Verifying…")
              : claimed
                ? muiLabel(dictionary, locale, "status.claimed", "Claimed")
                : locked
                  ? muiLabel(dictionary, locale, "status.locked", "Locked")
                  : muiLabel(dictionary, locale, "checkIn", "Check in")}
          </ButtonSlot>
        )}
      </Actions>
    </Root>
  );
}

export function MuiSpotGrid<TLocale extends string = SupportedLocale>({
  spots,
  state,
  verifyingSpotId,
  availabilityNow,
  rallyAvailabilityStatus,
  locale = "en" as TLocale,
  dictionary,
  onCheckIn,
  sx,
  slots,
  slotProps,
  renderSpotCard,
}: MuiSpotGridProps<TLocale>): ReactNode {
  const Root = slots?.root ?? Box;
  const Item = slots?.item ?? Box;
  const rootProps = slots?.root === undefined ? {} : { container: true, spacing: 2 };
  const itemProps = slots?.item === undefined ? {} : { xs: 12, sm: 6, md: 4 };
  const layout = {
    display: "grid",
    gap: 2,
    gridTemplateColumns: {
      xs: "1fr",
      sm: "repeat(2, minmax(0, 1fr))",
      md: "repeat(3, minmax(0, 1fr))",
    },
  };
  return (
    <Root
      {...slotProps?.root}
      {...rootProps}
      sx={[layout, ...(Array.isArray(sx) ? sx : [sx ?? {}])]}
    >
      {spots.map((spot) => {
        const status = evaluateSpotStatus(spot, state, {
          verifying: verifyingSpotId === spot.id,
        });
        const availability =
          availabilityNow === undefined
            ? undefined
            : rallyAvailabilityStatus !== undefined && rallyAvailabilityStatus !== "OPEN"
              ? { status: rallyAvailabilityStatus }
              : evaluateSpotAvailability(spot.availability, availabilityNow);
        const props: MuiSpotCardProps<TLocale> = {
          spot,
          state,
          status,
          ...(availability === undefined ? {} : { availability }),
          ...(availabilityNow === undefined
            ? {}
            : {
                availabilityStatus:
                  rallyAvailabilityStatus !== undefined && rallyAvailabilityStatus !== "OPEN"
                    ? rallyAvailabilityStatus
                    : (availability?.status ?? "OPEN"),
              }),
          prerequisiteNames: (spot.prerequisites ?? [])
            .map((id) => spots.find((candidate) => candidate.id === id))
            .filter((candidate): candidate is PublicSpotItem<TLocale> => candidate !== undefined)
            .map((candidate) => localized(candidate.name, locale)),
          locale,
          ...(dictionary === undefined ? {} : { dictionary }),
          ...(onCheckIn === undefined ? {} : { onCheckIn }),
        };
        return (
          <Item {...slotProps?.item} {...itemProps} key={spot.id}>
            {renderSpotCard?.(props) ?? <MuiSpotCard {...props} />}
          </Item>
        );
      })}
    </Root>
  );
}

function rewardStatus(state: RewardState | undefined): RewardState["status"] {
  return state?.status ?? "LOCKED";
}

export function MuiRewardCard<TLocale extends string = SupportedLocale>({
  reward,
  state,
  progress,
  missingSpotNames,
  inventory,
  locale,
  dictionary,
  onView,
  onClaim,
  sx,
  slots,
  slotProps,
}: MuiRewardCardProps<TLocale>): ReactNode {
  const [open, setOpen] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimFailed, setClaimFailed] = useState(false);
  const [staffPasscode, setStaffPasscode] = useState("");
  const claimingRef = useRef(false);
  const Root = slots?.root ?? Card;
  const Content = slots?.content ?? CardContent;
  const Actions = slots?.actions ?? CardActions;
  const DialogSlot = slots?.dialog ?? Dialog;
  const ButtonSlot = slots?.button ?? Button;
  const rootProps = slotProps?.root ?? {};
  const status = rewardStatus(state);
  const viewOnly = reward.redemptionMethod === "view_only";
  const { available: canClaim, remaining } = getRewardAvailability(reward, state, inventory);
  const claim = async (): Promise<void> => {
    if (claimingRef.current || onClaim === undefined) return;
    claimingRef.current = true;
    setClaiming(true);
    setClaimFailed(false);
    try {
      const options =
        reward.redemptionMethod === "staff_passcode"
          ? { staffPasscode: staffPasscode.trim() }
          : undefined;
      const result = await (options === undefined
        ? onClaim(reward.id)
        : onClaim(reward.id, options));
      if (typeof result === "object" && result !== null && "ok" in result && result.ok === false) {
        setClaimFailed(true);
      } else {
        setStaffPasscode("");
        setOpen(false);
      }
    } catch {
      setClaimFailed(true);
    } finally {
      claimingRef.current = false;
      setClaiming(false);
    }
  };
  return (
    <>
      <Root {...rootProps} sx={sx} variant="outlined">
        <Content {...(slotProps?.content ?? {})}>
          <Stack direction="row" spacing={1} alignItems="center">
            <RedeemIcon color={canClaim ? "primary" : "disabled"} />
            <Typography variant="h6" component="h3">
              {localized(reward.title, locale)}
            </Typography>
          </Stack>
          {reward.description !== undefined && (
            <Typography color="text.secondary">{localized(reward.description, locale)}</Typography>
          )}
          {progress !== undefined && !progress.isUnlocked && (
            <Stack
              spacing={0.5}
              aria-label={muiLabel(dictionary, locale, "reward.progress", "Reward progress")}
            >
              <LinearProgress
                variant="determinate"
                value={progress.percentage}
                aria-label={muiLabel(dictionary, locale, "reward.progress", "Reward progress")}
              />
              <Typography variant="body2">
                {progress.acquired} / {progress.required}
              </Typography>
              {(missingSpotNames?.length ?? 0) > 0 && (
                <Typography variant="body2">
                  {muiLabel(dictionary, locale, "reward.missingSpots", "Spots still needed")}:{" "}
                  {missingSpotNames?.join(", ")}
                </Typography>
              )}
            </Stack>
          )}
          {remaining !== undefined && (
            <Chip
              size="small"
              label={`${muiLabel(dictionary, locale, "reward.stock", "Stock")}: ${remaining}`}
            />
          )}
          <Chip
            size="small"
            label={muiLabel(dictionary, locale, `status.${status.toLowerCase()}`, status)}
            color={canClaim ? "success" : "default"}
          />
        </Content>
        <Actions {...(slotProps?.actions ?? {})}>
          <ButtonSlot
            {...(slotProps?.button ?? {})}
            variant="contained"
            disabled={!canClaim || (viewOnly ? onView === undefined : onClaim === undefined)}
            onClick={() => {
              if (viewOnly) onView?.(reward.id);
              else setOpen(true);
            }}
          >
            {viewOnly
              ? muiLabel(dictionary, locale, "reward.claim", "View reward")
              : muiLabel(dictionary, locale, "reward.redeem", "Redeem reward")}
          </ButtonSlot>
        </Actions>
      </Root>
      <DialogSlot
        {...(slotProps?.dialog ?? {})}
        open={open}
        onClose={() => {
          if (!claiming) {
            setStaffPasscode("");
            setClaimFailed(false);
            setOpen(false);
          }
        }}
        aria-labelledby={`reward-dialog-${reward.id}`}
      >
        <DialogTitle id={`reward-dialog-${reward.id}`}>
          {muiLabel(dictionary, locale, "reward.redeemTitle", "Redeem {reward}?").replace(
            "{reward}",
            localized(reward.title, locale),
          )}
        </DialogTitle>
        <DialogContent>
          {muiLabel(
            dictionary,
            locale,
            "reward.redeemWarning",
            "Once redeemed, this reward may not be available again.",
          )}
          {reward.redemptionMethod === "staff_passcode" && (
            <TextField
              label={muiLabel(dictionary, locale, "redemption.staffPasscode", "Staff passcode")}
              type="password"
              autoComplete="off"
              value={staffPasscode}
              onChange={(event) => setStaffPasscode(event.target.value)}
              disabled={claiming}
            />
          )}
          {claimFailed && (
            <Alert severity="error" role="alert">
              {muiLabel(
                dictionary,
                locale,
                "reward.claimFailed",
                "Could not redeem this reward. Please try again.",
              )}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            disabled={claiming}
            onClick={() => {
              setStaffPasscode("");
              setClaimFailed(false);
              setOpen(false);
            }}
          >
            {muiLabel(dictionary, locale, "redemption.cancel", "Cancel")}
          </Button>
          <Button
            disabled={
              claiming || (reward.redemptionMethod === "staff_passcode" && !staffPasscode.trim())
            }
            variant="contained"
            onClick={() => void claim()}
          >
            {muiLabel(dictionary, locale, "redemption.confirm", "Confirm")}
          </Button>
        </DialogActions>
      </DialogSlot>
    </>
  );
}

export function MuiRewardList<TLocale extends string = SupportedLocale>({
  rewards,
  config,
  state,
  locale = "en" as TLocale,
  dictionary,
  onView,
  onClaim,
  sx,
  slots,
  slotProps,
  renderRewardCard,
}: MuiRewardListProps<TLocale>): ReactNode {
  const Root = slots?.root ?? Stack;
  const Item = slots?.item ?? Box;
  return (
    <Root {...(slotProps?.root ?? {})} spacing={2} sx={sx}>
      {rewards.map((reward) => {
        const rewardState = state.rewards.find((item) => item.rewardId === reward.id);
        const progress =
          config === undefined
            ? undefined
            : (calculateRewardProgress(reward.id, state, config) ?? {
                rewardId: reward.id,
                isUnlocked: false,
                acquired: 0,
                required: 0,
                percentage: 0,
                missingStampIds: [],
              });
        const props: MuiRewardCardProps<TLocale> = {
          reward,
          ...(progress === undefined
            ? {}
            : {
                progress,
                missingSpotNames: progress.missingStampIds
                  .map((id) => config?.spots.find((spot) => spot.id === id))
                  .filter((spot): spot is PublicSpotItem<TLocale> => spot !== undefined)
                  .map((spot) => localized(spot.name, locale)),
              }),
          ...(rewardState === undefined ? {} : { state: rewardState }),
          ...(state.inventory === undefined ? {} : { inventory: state.inventory }),
          locale,
          ...(dictionary === undefined ? {} : { dictionary }),
          ...(onView === undefined ? {} : { onView }),
          ...(onClaim === undefined ? {} : { onClaim }),
        };
        return (
          <Item {...(slotProps?.item ?? {})} key={reward.id}>
            {renderRewardCard?.(props) ?? <MuiRewardCard {...props} />}
          </Item>
        );
      })}
    </Root>
  );
}

export function MuiSyncStatusBanner({
  status,
  locale = "en",
  dictionary,
  sx,
  autoHideDuration = null,
  slots,
  slotProps,
}: MuiSyncStatusBannerProps): ReactNode {
  if (!status.isSyncing && status.pendingCount === 0 && status.rejectedHistory.length === 0)
    return null;
  const SnackbarSlot = slots?.snackbar ?? Snackbar;
  const AlertSlot = slots?.alert ?? Alert;
  const rollback = status.rejectedHistory.at(-1)?.reason.message;
  const syncing = status.isSyncing;
  const severity = syncing ? "info" : rollback !== undefined ? "warning" : "info";
  const message = syncing
    ? muiLabel(dictionary, locale, "sync.syncing", "Syncing your latest activity…")
    : rollback !== undefined
      ? `${muiLabel(dictionary, locale, "sync.rollback", "Some activity was rolled back.")} ${rollback}`
      : `${muiLabel(dictionary, locale, "sync.offline", "Recording offline")} (${status.pendingCount} ${muiLabel(dictionary, locale, "sync.unsynced", "unsynced")})`;
  return (
    <SnackbarSlot
      {...(slotProps?.snackbar ?? {})}
      open
      autoHideDuration={autoHideDuration}
      sx={sx}
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
    >
      <AlertSlot
        {...(slotProps?.alert ?? {})}
        severity={severity}
        role={rollback !== undefined ? "alert" : "status"}
      >
        {message}
      </AlertSlot>
    </SnackbarSlot>
  );
}

export function MuiRallyViewer<TLocale extends string = SupportedLocale>({
  config: configProp,
  adapter,
  locale = "en" as TLocale,
  dictionary,
  sx,
  showSyncStatus = true,
  slots,
  slotProps,
  renderSpotCard,
  renderRewardCard,
  onStampStamped,
  renderNextAction,
  renderCompletion,
  nextAction,
  onNavigate,
  onViewReward,
  onCompleted,
}: MuiRallyViewerProps<TLocale>): ReactNode {
  const [stampedSpot, setStampedSpot] = useState<PublicSpotItem<TLocale> | null>(null);
  const [stampProgress, setStampProgress] = useState<StampRallyProgress | null>(null);
  const [subscribedState, setSubscribedState] = useState<StampRallyState | null>(null);
  const [localState, setLocalState] = useState<StampRallyState | null>(null);
  const [checkingSpot, setCheckingSpot] = useState<string | null>(null);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const checking = useRef(false);
  const pendingClaims = useRef(new Map<string, Promise<ClaimResult>>());
  const spotSection = useRef<HTMLElement>(null);
  const completedRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (adapter?.subscribe === undefined) return;
    return adapter.subscribe(setSubscribedState);
  }, [adapter]);
  const config = configProp ?? (adapter?.config as PublicRallyConfig<TLocale> | undefined);
  const state =
    config === undefined
      ? defaultState("")
      : (subscribedState ?? localState ?? adapter?.state ?? defaultState(config.id));
  const progress = config === undefined ? undefined : calculateProgress(state, config);
  const [clock, setClock] = useState(() => new Date().toISOString());
  useEffect(() => {
    if (
      nextAction?.now !== undefined ||
      config === undefined ||
      (config.availability === undefined &&
        config.spots.every((spot) => spot.availability === undefined))
    )
      return;
    const update = (): void => setClock(new Date().toISOString());
    update();
    const timer = window.setInterval(update, 1_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [config, nextAction?.now]);
  const availabilityNow = nextAction?.now ?? clock;
  const suggestions =
    config === undefined
      ? []
      : getNextSpotSuggestions(state, config, {
          ...(nextAction?.strategy === undefined ? {} : { strategy: nextAction.strategy }),
          ...(nextAction?.rewardId === undefined ? {} : { rewardId: nextAction.rewardId }),
          ...(nextAction?.availability === undefined
            ? { availability: "exclude_closed" as const }
            : { availability: nextAction.availability }),
          now: availabilityNow,
          ...(nextAction?.currentLocation === undefined
            ? {}
            : { currentLocation: nextAction.currentLocation }),
        });
  useEffect(() => {
    if (progress !== undefined && completedRef.current === false && progress.isCompleted)
      onCompleted?.(progress, state);
    if (progress !== undefined) completedRef.current = progress.isCompleted;
  }, [onCompleted, progress, state]);
  if (config === undefined || progress === undefined)
    return <Alert severity="error">A rally config or adapter is required.</Alert>;
  const Root = slots?.root ?? Box;
  const Header = slots?.header ?? Box;
  const Progress = slots?.progress ?? LinearProgress;
  const SpotGrid = slots?.spotGrid ?? MuiSpotGrid;
  const RewardList = slots?.rewardList ?? MuiRewardList;
  const SyncBanner = slots?.syncStatusBanner ?? MuiSyncStatusBanner;
  const busy = adapter?.isLoading === true || checkingSpot !== null;
  const handleCheckIn = async (spotId: string, proof: unknown): Promise<unknown> => {
    if (adapter === undefined || checking.current) return undefined;
    checking.current = true;
    setCheckingSpot(spotId);
    setCheckInError(null);
    setStampedSpot(null);
    try {
      const result = await adapter.onCheckIn(spotId, proof);
      if (result.ok) {
        const spot = config.spots.find((item) => item.id === spotId);
        setLocalState(result.value.state);
        setStampProgress(calculateProgress(result.value.state, config));
        if (spot !== undefined) {
          setStampedSpot(spot);
          onStampStamped?.(spot as unknown as SpotItem<TLocale>);
        }
      } else {
        const unavailable =
          result.error.code === "RALLY_UNAVAILABLE" || result.error.code === "SPOT_UNAVAILABLE";
        setCheckInError(
          unavailable
            ? muiLabel(
                dictionary,
                locale,
                "availability.checkInClosed",
                "Check-in is closed. Check the opening hours and try again.",
              )
            : muiLabel(
                dictionary,
                locale,
                "verificationFailed",
                "Verification failed. Check your details and try again.",
              ),
        );
      }
      return result;
    } catch {
      setCheckInError(
        muiLabel(
          dictionary,
          locale,
          "verificationFailed",
          "Verification failed. Check your details and try again.",
        ),
      );
      return { ok: false };
    } finally {
      checking.current = false;
      setCheckingSpot(null);
    }
  };
  const handleClaim = (rewardId: string, options?: ClaimOptions): Promise<ClaimResult> => {
    if (adapter === undefined) throw new Error("A rally adapter is required.");
    const pending = pendingClaims.current.get(rewardId);
    if (pending !== undefined) return pending;
    const request = Promise.resolve()
      .then(() =>
        options === undefined
          ? adapter.onClaimReward(rewardId)
          : adapter.onClaimReward(rewardId, options),
      )
      .then((result) => {
        if (result.ok) setLocalState(result.value.state);
        return result;
      })
      .finally(() => pendingClaims.current.delete(rewardId));
    pendingClaims.current.set(rewardId, request);
    return request;
  };
  const rootProps = slotProps?.root ?? {};
  const viewSpot = (suggestion: NextSpotSuggestion): void => {
    const target = Array.from(
      spotSection.current?.querySelectorAll<HTMLElement>("[data-spot-id]") ?? [],
    ).find((element) => element.dataset.spotId === suggestion.spot.id);
    target?.scrollIntoView?.({ block: "start" });
    target?.focus({ preventScroll: true });
  };
  return (
    <Root
      {...rootProps}
      sx={sx}
      component="section"
      aria-label={muiLabel(dictionary, locale, "viewer", "Stamp rally")}
    >
      <Header {...(slotProps?.header ?? {})}>
        <Typography variant="h4" component="h1">
          {localized(config.title, locale)}
        </Typography>
        {(config.availability !== undefined ||
          config.spots.some(({ availability }) => availability !== undefined)) && (
          <Typography role="status">
            {muiLabel(
              dictionary,
              locale,
              `availability.${evaluateRallyAvailability(config.availability, availabilityNow).status.toLowerCase()}`,
              evaluateRallyAvailability(config.availability, availabilityNow).status,
            )}
          </Typography>
        )}
        {evaluateRallyAvailability(config.availability, availabilityNow).status === "UPCOMING" &&
          config.availability?.startsAt !== undefined && (
            <Typography>
              {muiLabel(
                dictionary,
                locale,
                "availability.rallyStarts",
                "Rally starts: {date}",
              ).replace("{date}", config.availability.startsAt)}
            </Typography>
          )}
        <Typography variant="body2">
          {progress.completionAcquired} / {progress.completionRequired}
        </Typography>
        {progress.completionRequired !== progress.total && (
          <Typography variant="body2">
            {muiLabel(dictionary, locale, "overallProgress", "Overall")}: {progress.acquired} /{" "}
            {progress.total}
          </Typography>
        )}
        <Progress
          {...(slotProps?.progress ?? {})}
          variant="determinate"
          value={progress.completionPercentage}
        />
      </Header>
      {adapter?.error !== null && adapter?.error !== undefined && (
        <Alert severity="error">{adapter.error.message}</Alert>
      )}
      {checkInError !== null && (
        <Alert severity="error" role="alert">
          {checkInError}
        </Alert>
      )}
      {stampedSpot !== null && (
        <Alert
          severity="success"
          role="status"
          sx={{
            animation: "stamprally-stamp-pop 600ms ease-out",
            "@media (prefers-reduced-motion: reduce)": { animation: "none" },
          }}
        >
          {localized(stampedSpot.name, locale)} —{" "}
          {muiLabel(
            dictionary,
            locale,
            "feedback.stampAcquired",
            "{spot} collected. {acquired}/{required} to complete.",
          )
            .replace("{spot}", localized(stampedSpot.name, locale))
            .replace(
              "{acquired}",
              String(stampProgress?.completionAcquired ?? progress.completionAcquired),
            )
            .replace(
              "{required}",
              String(stampProgress?.completionRequired ?? progress.completionRequired),
            )}
        </Alert>
      )}
      {showSyncStatus && adapter !== undefined && (
        <SyncBanner
          {...(slotProps?.syncStatusBanner ?? {})}
          status={adapter.syncState}
          locale={locale}
          {...(dictionary === undefined ? {} : { dictionary })}
        />
      )}
      {!progress.isCompleted &&
        nextAction?.enabled !== false &&
        (renderNextAction?.({
          suggestions,
          locale,
          progress: {
            acquired: progress.completionAcquired,
            required: progress.completionRequired,
          },
          ...(renderSpotCard === undefined && slots?.spotGrid === undefined
            ? { onViewSpot: viewSpot }
            : {}),
          ...(dictionary === undefined ? {} : { dictionary }),
          ...(nextAction?.currentLocation === undefined
            ? {}
            : { currentLocation: nextAction.currentLocation }),
          ...(onNavigate === undefined
            ? {}
            : { onNavigate: (suggestion) => onNavigate(suggestion.spot, suggestion) }),
          ...(nextAction?.maxSuggestions === undefined
            ? {}
            : { maxSuggestions: nextAction.maxSuggestions }),
        }) ?? (
          <MuiNextActionPanel
            suggestions={suggestions}
            locale={locale}
            progress={{
              acquired: progress.completionAcquired,
              required: progress.completionRequired,
            }}
            {...(renderSpotCard === undefined && slots?.spotGrid === undefined
              ? { onViewSpot: viewSpot }
              : {})}
            {...(dictionary === undefined ? {} : { dictionary })}
            {...(nextAction?.currentLocation === undefined
              ? {}
              : { currentLocation: nextAction.currentLocation })}
            {...(onNavigate === undefined
              ? {}
              : { onNavigate: (suggestion) => onNavigate(suggestion.spot, suggestion) })}
            {...(nextAction?.maxSuggestions === undefined
              ? {}
              : { maxSuggestions: nextAction.maxSuggestions })}
          />
        ))}
      {progress.isCompleted &&
        (renderCompletion?.({
          progress,
          rewards: config.rewards,
          rewardStates: state.rewards,
          ...(state.inventory === undefined ? {} : { inventory: state.inventory }),
          locale,
          ...(dictionary === undefined ? {} : { dictionary }),
          ...(onViewReward === undefined ? {} : { onViewReward }),
          ...(adapter === undefined ? {} : { onClaimReward: handleClaim }),
        }) ?? (
          <MuiCompletionPanel
            progress={progress}
            rewards={config.rewards}
            rewardStates={state.rewards}
            {...(state.inventory === undefined ? {} : { inventory: state.inventory })}
            locale={locale}
            {...(dictionary === undefined ? {} : { dictionary })}
            {...(onViewReward === undefined ? {} : { onViewReward })}
            {...(adapter === undefined ? {} : { onClaimReward: handleClaim })}
          />
        ))}
      {busy ? (
        <LinearProgress aria-label={muiLabel(dictionary, locale, "loading", "Loading")} />
      ) : null}
      {(() => {
        const spots = progress.isCompleted
          ? config.spots.filter((spot) => evaluateSpotStatus(spot, state) !== "CLAIMED")
          : config.spots;
        const claimedSpots = progress.isCompleted
          ? config.spots.filter((spot) => evaluateSpotStatus(spot, state) === "CLAIMED")
          : [];
        const renderGrid = (gridSpots: ReadonlyArray<PublicSpotItem<TLocale>>): ReactNode => (
          <SpotGrid
            {...(slotProps?.spotGrid ?? {})}
            spots={gridSpots}
            state={state}
            {...(checkingSpot === null ? {} : { verifyingSpotId: checkingSpot })}
            availabilityNow={availabilityNow}
            rallyAvailabilityStatus={
              evaluateRallyAvailability(config.availability, availabilityNow).status
            }
            locale={locale}
            {...(dictionary === undefined ? {} : { dictionary })}
            {...(adapter === undefined || busy ? {} : { onCheckIn: handleCheckIn })}
            {...(renderSpotCard === undefined ? {} : { renderSpotCard })}
          />
        );
        return (
          <>
            {(!progress.isCompleted || spots.length > 0) && (
              <section
                ref={spotSection}
                aria-label={muiLabel(dictionary, locale, "moreToExplore", "More to explore")}
              >
                {progress.isCompleted && (
                  <Typography variant="h5" component="h2" sx={{ mt: 4 }}>
                    {muiLabel(dictionary, locale, "moreToExplore", "More to explore")}
                  </Typography>
                )}
                {renderGrid(spots)}
              </section>
            )}
            {claimedSpots.length > 0 && (
              <details>
                <summary>
                  {muiLabel(dictionary, locale, "completedSpots", "Claimed spots")} (
                  {claimedSpots.length})
                </summary>
                {renderGrid(claimedSpots)}
              </details>
            )}
          </>
        );
      })()}
      <Typography variant="h5" component="h2" sx={{ mt: 4 }}>
        {muiLabel(dictionary, locale, "rewards", "Rewards")}
      </Typography>
      <RewardList
        {...(slotProps?.rewardList ?? {})}
        rewards={config.rewards}
        config={config}
        state={state}
        locale={locale}
        {...(dictionary === undefined ? {} : { dictionary })}
        {...(onViewReward === undefined ? {} : { onView: onViewReward })}
        {...(adapter === undefined ? {} : { onClaim: handleClaim })}
        {...(renderRewardCard === undefined ? {} : { renderRewardCard })}
      />
    </Root>
  );
}

export interface MuiSpotEditorProps<
  TLocale extends string = SupportedLocale,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly spot: SpotItem<TLocale, TMeta>;
  readonly availableSpotIds?: ReadonlyArray<string>;
  readonly locale?: TLocale;
  readonly dictionary?: LocaleDictionary<TLocale>;
  readonly onChange: (spot: SpotItem<TLocale, TMeta>) => void;
  readonly onRemove?: () => void;
  readonly sx?: MuiSx;
  readonly slots?: { readonly root?: MuiSlot; readonly removeButton?: MuiSlot };
  readonly slotProps?: MuiSlotProps;
}

function conditionFor(type: CheckInCondition["type"]): CheckInCondition {
  if (type === "qr") return { type: "qr", secretToken: "" };
  if (type === "gps") return { type: "gps", latitude: 0, longitude: 0, radiusMeters: 100 };
  if (type === "nfc") return { type: "nfc", tagId: "" };
  if (type === "custom") return { type: "custom", validatorName: "" };
  return { type: "passcode", code: "" };
}

export function MuiSpotEditor<
  TLocale extends string = SupportedLocale,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
>({
  spot,
  availableSpotIds = [],
  locale = "en" as TLocale,
  dictionary,
  onChange,
  onRemove,
  sx,
  slots,
  slotProps,
}: MuiSpotEditorProps<TLocale, TMeta>): ReactNode {
  const Root = slots?.root ?? Box;
  const RemoveButton = slots?.removeButton ?? IconButton;
  const updateText = (key: "name" | "description" | "hint", value: string): void =>
    onChange({ ...spot, [key]: updateLocalizedField(spot[key] ?? "", locale, value) });
  const [condition, ...otherConditions] = spot.conditions;
  const conditionType = condition?.type ?? "passcode";
  const updateCondition = (next: CheckInCondition) =>
    onChange({ ...spot, conditions: [next, ...otherConditions] });
  return (
    <Root {...(slotProps?.root ?? {})} sx={sx}>
      <Stack spacing={2}>
        <TextField
          label="Title"
          value={localized(spot.name, locale)}
          onChange={(event) => updateText("name", event.target.value)}
        />
        <TextField
          label="Description"
          value={localized(spot.description, locale)}
          onChange={(event) => updateText("description", event.target.value)}
        />
        <TextField
          label="Hint"
          value={localized(spot.hint, locale)}
          onChange={(event) => updateText("hint", event.target.value)}
        />
        <Typography variant="subtitle2">Location</Typography>
        <TextField
          label="Latitude"
          type="number"
          inputProps={{ min: -90, max: 90, step: "any" }}
          value={spot.location?.latitude ?? ""}
          onChange={(event) => {
            if (event.target.value === "") {
              if (spot.location === undefined) return;
              const { location: _removed, ...withoutLocation } = spot;
              onChange(withoutLocation);
              return;
            }
            onChange({
              ...spot,
              location: {
                latitude: Number(event.target.value),
                longitude: spot.location?.longitude ?? 0,
                ...(spot.location?.address === undefined ? {} : { address: spot.location.address }),
              },
            });
          }}
        />
        <TextField
          label="Longitude"
          type="number"
          inputProps={{ min: -180, max: 180, step: "any" }}
          value={spot.location?.longitude ?? ""}
          onChange={(event) => {
            if (event.target.value === "") {
              if (spot.location === undefined) return;
              const { location: _removed, ...withoutLocation } = spot;
              onChange(withoutLocation);
              return;
            }
            onChange({
              ...spot,
              location: {
                latitude: spot.location?.latitude ?? 0,
                longitude: Number(event.target.value),
                ...(spot.location?.address === undefined ? {} : { address: spot.location.address }),
              },
            });
          }}
        />
        <AvailabilityEditor
          locale={locale}
          {...(dictionary === undefined ? {} : { dictionary })}
          {...(spot.availability === undefined ? {} : { value: spot.availability })}
          onChange={(availability) => {
            if (availability === undefined) {
              const { availability: _availability, ...rest } = spot;
              onChange(rest);
            } else onChange({ ...spot, availability });
          }}
        />
        <TextField
          label="Address"
          value={localized(spot.location?.address, locale)}
          onChange={(event) =>
            onChange({
              ...spot,
              location: {
                latitude: spot.location?.latitude ?? 0,
                longitude: spot.location?.longitude ?? 0,
                address: updateLocalizedField(
                  spot.location?.address ?? "",
                  locale,
                  event.target.value,
                ),
              },
            })
          }
        />
        <FormControl fullWidth>
          <InputLabel id={`condition-${spot.id}`}>Verification method</InputLabel>
          <Select
            labelId={`condition-${spot.id}`}
            label="Verification method"
            value={conditionType}
            onChange={(event) =>
              updateCondition(conditionFor(event.target.value as CheckInCondition["type"]))
            }
          >
            <MenuItem value="passcode">Passcode</MenuItem>
            <MenuItem value="qr">QR</MenuItem>
            <MenuItem value="gps">GPS</MenuItem>
            <MenuItem value="nfc">NFC</MenuItem>
            <MenuItem value="custom">Custom</MenuItem>
          </Select>
        </FormControl>
        {condition?.type === "passcode" && (
          <>
            <TextField
              label={muiLabel(dictionary, locale, "passcode", "Passcode")}
              value={condition.code}
              onChange={(event) => updateCondition({ ...condition, code: event.target.value })}
            />
            {(["caseSensitive", "normalizeWidth", "trim"] as const).map((key) => (
              <FormControlLabel
                key={key}
                label={muiLabel(dictionary, locale, key, key)}
                control={
                  <Switch
                    checked={condition[key] ?? key === "caseSensitive"}
                    onChange={(_, checked) => updateCondition({ ...condition, [key]: checked })}
                  />
                }
              />
            ))}
          </>
        )}
        <FormControl fullWidth>
          <InputLabel id={`prerequisite-${spot.id}`}>Prerequisite spot</InputLabel>
          <Select
            labelId={`prerequisite-${spot.id}`}
            label="Prerequisite spot"
            value={spot.prerequisites?.[0] ?? ""}
            onChange={(event) =>
              onChange({
                ...spot,
                prerequisites: event.target.value === "" ? [] : [event.target.value],
              })
            }
          >
            <MenuItem value="">None</MenuItem>
            {availableSpotIds
              .filter((id) => id !== spot.id)
              .map((id) => (
                <MenuItem key={id} value={id}>
                  {id}
                </MenuItem>
              ))}
          </Select>
        </FormControl>
        {onRemove !== undefined && (
          <RemoveButton
            {...(slotProps?.removeButton ?? {})}
            aria-label={`Delete ${localized(spot.name, locale)}`}
            onClick={onRemove}
          >
            <DeleteOutlineIcon />
          </RemoveButton>
        )}
      </Stack>
    </Root>
  );
}

export interface MuiSpotListProps<
  TLocale extends string = SupportedLocale,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly spots: ReadonlyArray<SpotItem<TLocale, TMeta>>;
  readonly locale?: TLocale;
  readonly dictionary?: LocaleDictionary<TLocale>;
  readonly onAdd: () => void;
  readonly onChange: (spot: SpotItem<TLocale, TMeta>) => void;
  readonly onRemove: (spotId: string) => void;
  readonly onMove: (fromIndex: number, toIndex: number) => void;
  readonly sx?: MuiSx;
  readonly slots?: {
    readonly root?: MuiSlot;
    readonly list?: MuiSlot;
    readonly item?: MuiSlot;
    readonly addButton?: MuiSlot;
  };
  readonly slotProps?: MuiSlotProps;
}

export function MuiSpotList<
  TLocale extends string = SupportedLocale,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
>({
  spots,
  locale = "en" as TLocale,
  dictionary,
  onAdd,
  onChange,
  onRemove,
  onMove,
  sx,
  slots,
  slotProps,
}: MuiSpotListProps<TLocale, TMeta>): ReactNode {
  const Root = slots?.root ?? Box;
  const ListSlot = slots?.list ?? List;
  const ItemSlot = slots?.item ?? ListItem;
  const AddButton = slots?.addButton ?? Button;
  return (
    <Root {...(slotProps?.root ?? {})} {...(sx === undefined ? {} : { sx })}>
      <AddButton
        {...(slotProps?.addButton ?? {})}
        startIcon={<RedeemIcon />}
        variant="outlined"
        onClick={onAdd}
      >
        Add spot
      </AddButton>
      <ListSlot {...(slotProps?.list ?? {})}>
        {spots.map((spot, index) => (
          <ItemSlot {...(slotProps?.item ?? {})} key={spot.id} divider sx={{ display: "block" }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle1">{localized(spot.name, locale)}</Typography>
              <span>
                <IconButton
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => onMove(index, index - 1)}
                >
                  <ArrowUpwardIcon />
                </IconButton>
                <IconButton
                  aria-label="Move down"
                  disabled={index === spots.length - 1}
                  onClick={() => onMove(index, index + 1)}
                >
                  <ArrowDownwardIcon />
                </IconButton>
              </span>
            </Stack>
            <MuiSpotEditor
              spot={spot}
              availableSpotIds={spots.map((item) => item.id)}
              locale={locale}
              {...(dictionary === undefined ? {} : { dictionary })}
              onChange={onChange}
              onRemove={() => onRemove(spot.id)}
            />
          </ItemSlot>
        ))}
      </ListSlot>
    </Root>
  );
}

export interface MuiRewardEditorProps<TLocale extends string = SupportedLocale> {
  readonly reward: Reward<TLocale>;
  readonly locale?: TLocale;
  readonly onChange: (reward: Reward<TLocale>) => void;
  readonly onRemove?: () => void;
  readonly sx?: MuiSx;
  readonly slots?: {
    readonly root?: MuiSlot;
    readonly dialog?: MuiSlot;
    readonly button?: MuiSlot;
  };
  readonly slotProps?: MuiSlotProps;
}

export function MuiRewardEditor<TLocale extends string = SupportedLocale>({
  reward,
  locale = "en" as TLocale,
  onChange,
  onRemove,
  sx,
  slots,
  slotProps,
}: MuiRewardEditorProps<TLocale>): ReactNode {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [stockEnabled, setStockEnabled] = useState(reward.stockLimit !== undefined);
  const [userLimitEnabled, setUserLimitEnabled] = useState(reward.userClaimLimit !== undefined);
  const updateOptionalNumber = (
    key: "stockLimit" | "userClaimLimit",
    value: number | undefined,
  ): void => {
    if (value === undefined) {
      if (key === "stockLimit") {
        const { stockLimit: _removed, ...next } = reward;
        onChange(next);
      } else {
        const { userClaimLimit: _removed, ...next } = reward;
        onChange(next);
      }
      return;
    }
    if (key === "stockLimit") onChange({ ...reward, stockLimit: value });
    else onChange({ ...reward, userClaimLimit: value });
  };
  const Root = slots?.root ?? Box;
  const DialogSlot = slots?.dialog ?? Dialog;
  const ButtonSlot = slots?.button ?? Button;
  const numberField = (
    key: "requiredStampCount" | "stockLimit" | "userClaimLimit",
    enabled: boolean,
  ): ReactNode => (
    <TextField
      label={
        key === "requiredStampCount"
          ? "Required stamps"
          : key === "stockLimit"
            ? "Stock limit"
            : "User claim limit"
      }
      type="number"
      disabled={key !== "requiredStampCount" && !enabled}
      value={reward[key] ?? ""}
      onChange={(event) => {
        const value = event.target.value === "" ? undefined : Number(event.target.value);
        if (key === "requiredStampCount") {
          if (value !== undefined) onChange({ ...reward, requiredStampCount: value });
        } else updateOptionalNumber(key, value);
      }}
    />
  );
  return (
    <Root {...(slotProps?.root ?? {})} {...(sx === undefined ? {} : { sx })}>
      <Stack spacing={2}>
        <TextField
          label="Title"
          value={localized(reward.title, locale)}
          onChange={(event) =>
            onChange({
              ...reward,
              title: updateLocalizedField(reward.title, locale, event.target.value),
            })
          }
        />
        <TextField
          label="Description"
          value={localized(reward.description, locale)}
          onChange={(event) =>
            onChange({
              ...reward,
              description: updateLocalizedField(
                reward.description ?? "",
                locale,
                event.target.value,
              ),
            })
          }
        />
        {numberField("requiredStampCount", true)}
        <FormControlLabel
          control={
            <Switch
              checked={stockEnabled}
              onChange={(event) => {
                setStockEnabled(event.target.checked);
                updateOptionalNumber(
                  "stockLimit",
                  event.target.checked ? (reward.stockLimit ?? 1) : undefined,
                );
              }}
            />
          }
          label="Limit inventory"
        />
        {numberField("stockLimit", stockEnabled)}
        <FormControlLabel
          control={
            <Switch
              checked={userLimitEnabled}
              onChange={(event) => {
                setUserLimitEnabled(event.target.checked);
                updateOptionalNumber(
                  "userClaimLimit",
                  event.target.checked ? (reward.userClaimLimit ?? 1) : undefined,
                );
              }}
            />
          }
          label="Limit per user"
        />
        {numberField("userClaimLimit", userLimitEnabled)}
        <ButtonSlot {...(slotProps?.button ?? {})} onClick={() => setAdvancedOpen(true)}>
          Passcode and unlock conditions
        </ButtonSlot>
        {onRemove !== undefined && (
          <Button color="error" startIcon={<DeleteOutlineIcon />} onClick={onRemove}>
            Delete reward
          </Button>
        )}
      </Stack>
      <DialogSlot
        {...(slotProps?.dialog ?? {})}
        open={advancedOpen}
        onClose={() => setAdvancedOpen(false)}
      >
        <DialogTitle>Advanced reward settings</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            margin="dense"
            label="Staff passcode"
            value={reward.staffPasscode ?? ""}
            onChange={(event) => {
              if (event.target.value === "") {
                const { staffPasscode: _removed, ...next } = reward;
                onChange(next);
              } else onChange({ ...reward, staffPasscode: event.target.value });
            }}
          />
          <TextField
            fullWidth
            margin="dense"
            label="Digital content URL"
            value={reward.digitalContentUrl ?? ""}
            onChange={(event) => {
              if (event.target.value === "") {
                const { digitalContentUrl: _removed, ...next } = reward;
                onChange(next);
              } else onChange({ ...reward, digitalContentUrl: event.target.value });
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAdvancedOpen(false)}>Done</Button>
        </DialogActions>
      </DialogSlot>
    </Root>
  );
}

export interface MuiMetadataEditorProps {
  readonly publicMetadata?: Readonly<Record<string, unknown>>;
  readonly serverMetadata?: Readonly<Record<string, unknown>>;
  readonly onPublicMetadataChange: (metadata: Readonly<Record<string, unknown>>) => void;
  readonly onServerMetadataChange: (metadata: Readonly<Record<string, unknown>>) => void;
  readonly sx?: MuiSx;
  readonly slots?: { readonly root?: MuiSlot; readonly tabs?: MuiSlot; readonly table?: MuiSlot };
  readonly slotProps?: MuiSlotProps;
}

function MetadataTable({
  values,
  onChange,
  TableComponent = Table,
  tableProps = {},
}: {
  readonly values: Readonly<Record<string, unknown>>;
  readonly onChange: (values: Readonly<Record<string, unknown>>) => void;
  readonly TableComponent?: MuiSlot;
  readonly tableProps?: Record<string, unknown>;
}): ReactNode {
  const entries = Object.entries(values);
  const update = (oldKey: string, key: string, value: string): void => {
    const next = { ...values };
    if (oldKey !== key) delete next[oldKey];
    next[key] = value;
    onChange(next);
  };
  return (
    <TableComponent {...tableProps} size="small">
      <TableHead>
        <TableRow>
          <TableCell>Key</TableCell>
          <TableCell>Value</TableCell>
          <TableCell />
        </TableRow>
      </TableHead>
      <TableBody>
        {entries.map(([key, value]) => (
          <TableRow key={key}>
            <TableCell>
              <TextField
                variant="standard"
                value={key}
                onChange={(event) => update(key, event.target.value, String(value))}
              />
            </TableCell>
            <TableCell>
              <TextField
                variant="standard"
                value={String(value)}
                onChange={(event) => update(key, key, event.target.value)}
              />
            </TableCell>
            <TableCell>
              <IconButton
                aria-label={`Delete ${key}`}
                onClick={() => {
                  const next = { ...values };
                  delete next[key];
                  onChange(next);
                }}
              >
                <DeleteOutlineIcon />
              </IconButton>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </TableComponent>
  );
}

export function MuiMetadataEditor({
  publicMetadata = {},
  serverMetadata = {},
  onPublicMetadataChange,
  onServerMetadataChange,
  sx,
  slots,
  slotProps,
}: MuiMetadataEditorProps): ReactNode {
  const [tab, setTab] = useState(0);
  const values = tab === 0 ? publicMetadata : serverMetadata;
  const onChange = tab === 0 ? onPublicMetadataChange : onServerMetadataChange;
  const Root = slots?.root ?? Box;
  const TabsSlot = slots?.tabs ?? Tabs;
  const TableSlot = slots?.table ?? Table;
  return (
    <Root {...(slotProps?.root ?? {})} {...(sx === undefined ? {} : { sx })}>
      <TabsSlot
        {...(slotProps?.tabs ?? {})}
        value={tab}
        onChange={(_event: SyntheticEvent, value: number) => setTab(value)}
        aria-label="Metadata type"
      >
        <Tab label="publicMetadata" />
        <Tab label="serverMetadata" />
      </TabsSlot>
      <MetadataTable
        values={values}
        onChange={onChange}
        TableComponent={TableSlot}
        {...(slotProps?.table === undefined ? {} : { tableProps: slotProps.table })}
      />
      <Button onClick={() => onChange({ ...values, [`key${Object.keys(values).length + 1}`]: "" })}>
        Add metadata
      </Button>
    </Root>
  );
}

export interface MuiAdminRallyEditorProps<
  TLocale extends string = SupportedLocale,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly config: AdminRallyConfig<TLocale, TMeta>;
  readonly onChange: (config: AdminRallyConfig<TLocale, TMeta>) => void;
  readonly locale?: TLocale;
  readonly dictionary?: LocaleDictionary<TLocale>;
  readonly locales?: ReadonlyArray<TLocale>;
  readonly showLocalizationPreview?: boolean;
  readonly sx?: MuiSx;
  readonly slots?: {
    readonly root?: MuiSlot;
    readonly tabs?: MuiSlot;
    readonly tabPanel?: MuiSlot;
  };
  readonly slotProps?: MuiSlotProps;
}

function editorLabel<TLocale extends string>(
  dictionary: LocaleDictionary<TLocale> | undefined,
  locale: TLocale,
  key: string,
  fallback: string,
): string {
  return resolveMuiLabel(dictionary, locale, key, fallback);
}

export function MuiAdminRallyEditor<
  TLocale extends string = SupportedLocale,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
>({
  config: initialConfig,
  onChange,
  locale = "en" as TLocale,
  dictionary,
  locales,
  showLocalizationPreview = true,
  sx,
  slots,
  slotProps,
}: MuiAdminRallyEditorProps<TLocale, TMeta>): ReactNode {
  const editor = useAdminRallyEditor(initialConfig, { onChange });
  const [tab, setTab] = useState(0);
  const Root = slots?.root ?? Box;
  const TabsSlot = slots?.tabs ?? Tabs;
  const Panel = slots?.tabPanel ?? Box;
  const { config } = editor;
  const previewLocales =
    locales ??
    ([locale, "ja", "en"] as TLocale[]).filter(
      (item, index, values) => values.indexOf(item) === index,
    );
  const preflight = analyzeRallyExperience(config, { targetLocales: previewLocales });
  const updateMetadata = (
    key: "publicMetadata" | "serverMetadata",
    value: Readonly<Record<string, unknown>>,
  ): void => editor.update({ [key]: value } as Partial<AdminRallyConfig<TLocale, TMeta>>);
  return (
    <Root
      {...(slotProps?.root ?? {})}
      sx={sx}
      component="section"
      aria-label={editorLabel(dictionary, locale, "rallyEditor", "Rally editor")}
    >
      <Typography variant="h4" component="h1">
        {localized(config.title, locale)}
      </Typography>
      <Box
        component="section"
        aria-label={editorLabel(dictionary, locale, "preflight.title", "Publish readiness")}
      >
        <Typography variant="h5" component="h2">
          {editorLabel(dictionary, locale, "preflight.title", "Publish readiness")}
        </Typography>
        {preflight.length === 0 ? (
          <Typography>
            {editorLabel(dictionary, locale, "preflight.clear", "No issues found.")}
          </Typography>
        ) : (
          preflight.map((issue, index) => (
            <Alert
              key={`${issue.code}-${issue.path ?? index}`}
              severity={
                issue.severity === "error"
                  ? "error"
                  : issue.severity === "warning"
                    ? "warning"
                    : "info"
              }
            >
              <strong>
                {editorLabel(
                  dictionary,
                  locale,
                  `preflight.${issue.severity}`,
                  issue.severity.toUpperCase(),
                )}
              </strong>{" "}
              {issue.message}
              {issue.path !== undefined && (
                <Typography component="code" display="block">
                  {issue.path}
                </Typography>
              )}
            </Alert>
          ))
        )}
      </Box>
      <TabsSlot
        {...(slotProps?.tabs ?? {})}
        value={tab}
        onChange={(_event: SyntheticEvent, value: number) => setTab(value)}
        aria-label="Rally editor sections"
      >
        <Tab label="Basic settings" />
        <Tab label="Spots" />
        <Tab label="Rewards" />
        <Tab label="Metadata" />
        <Tab label="Theme" />
        {showLocalizationPreview && <Tab label="Translations" />}
      </TabsSlot>
      <Panel {...(slotProps?.tabPanel ?? {})} role="tabpanel" sx={{ pt: 3 }}>
        {tab === 0 && (
          <Stack spacing={2}>
            <TextField
              label="Title"
              value={localized(config.title, locale)}
              onChange={(event) =>
                editor.update({
                  title: updateLocalizedField(config.title, locale, event.target.value),
                })
              }
            />
            <Typography variant="subtitle2">
              {editorLabel(dictionary, locale, "rallyAvailability", "Rally availability")}
            </Typography>
            {(["startsAt", "endsAt"] as const).map((key) => (
              <TextField
                key={key}
                label={editorLabel(
                  dictionary,
                  locale,
                  `availability.${key}`,
                  key === "startsAt" ? "Starts at" : "Ends at",
                )}
                type="datetime-local"
                InputLabelProps={{ shrink: true }}
                value={
                  config.availability?.[key] === undefined
                    ? ""
                    : formatDateTimeLocal(
                        config.availability[key],
                        config.availability.timezone ?? "UTC",
                      )
                }
                onChange={(event) => {
                  const availability = { ...config.availability };
                  if (event.target.value === "") delete availability[key];
                  else {
                    const parsed = parseDateTimeLocal(
                      event.target.value,
                      availability.timezone ?? "UTC",
                    );
                    if (parsed === undefined) return;
                    availability[key] = parsed;
                  }
                  editor.update({ availability });
                }}
              />
            ))}
            <TextField
              label={editorLabel(dictionary, locale, "availability.timezone", "Timezone")}
              placeholder="Asia/Tokyo"
              value={config.availability?.timezone ?? ""}
              onChange={(event) => {
                const availability = { ...config.availability };
                if (event.target.value === "") delete availability.timezone;
                else availability.timezone = event.target.value;
                editor.update({ availability });
              }}
            />
            <FormControl fullWidth>
              <InputLabel id="completion-condition-label">Completion condition</InputLabel>
              <Select
                labelId="completion-condition-label"
                label="Completion condition"
                value={config.completion?.condition.type ?? "all_spots"}
                onChange={(event) => {
                  const type = event.target.value;
                  if (type === "stamp_count")
                    editor.update({ completion: { condition: { type, count: 1 } } });
                  else if (type === "stamps")
                    editor.update({
                      completion: {
                        condition: {
                          type,
                          stampIds: config.spots[0] === undefined ? [] : [config.spots[0].id],
                        },
                      },
                    });
                  else editor.update({ completion: { condition: { type: "all_spots" } } });
                }}
              >
                <MenuItem value="all_spots">All spots</MenuItem>
                <MenuItem value="stamp_count">Stamp count</MenuItem>
                <MenuItem value="stamps">Selected spots</MenuItem>
              </Select>
            </FormControl>
            {config.completion?.condition.type === "stamp_count" && (
              <TextField
                label="Required stamps"
                type="number"
                inputProps={{ min: 1 }}
                value={config.completion.condition.count}
                onChange={(event) =>
                  editor.update({
                    completion: {
                      condition: { type: "stamp_count", count: Number(event.target.value) },
                    },
                  })
                }
              />
            )}
            {config.completion?.condition.type === "stamps" &&
              config.spots.map((spot) => (
                <FormControlLabel
                  key={spot.id}
                  control={
                    <Switch
                      checked={
                        config.completion?.condition.type === "stamps" &&
                        config.completion.condition.stampIds.includes(spot.id)
                      }
                      onChange={(event) => {
                        if (config.completion?.condition.type !== "stamps") return;
                        const stampIds = event.target.checked
                          ? [...config.completion.condition.stampIds, spot.id]
                          : config.completion.condition.stampIds.filter((id) => id !== spot.id);
                        editor.update({ completion: { condition: { type: "stamps", stampIds } } });
                      }}
                    />
                  }
                  label={localized(spot.name, locale)}
                />
              ))}
            <TextField
              label="Description"
              value={localized(config.description, locale)}
              onChange={(event) =>
                editor.update({
                  description: updateLocalizedField(
                    config.description ?? "",
                    locale,
                    event.target.value,
                  ),
                })
              }
            />
            <TextField
              label="Server endpoint"
              value={config.serverEndpoint ?? ""}
              onChange={(event) => editor.update({ serverEndpoint: event.target.value })}
            />
          </Stack>
        )}
        {tab === 1 && (
          <MuiSpotList
            spots={config.spots}
            locale={locale}
            {...(dictionary === undefined ? {} : { dictionary })}
            onAdd={() => editor.addSpot()}
            onChange={(spot) => editor.updateSpot(spot.id, spot)}
            onRemove={editor.removeSpot}
            onMove={editor.reorderSpots}
          />
        )}
        {tab === 2 && (
          <Stack spacing={2}>
            {config.rewards.map((reward, index) => (
              <Accordion key={reward.id} defaultExpanded={index === 0}>
                <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                  {localized(reward.title, locale)}
                </AccordionSummary>
                <AccordionDetails>
                  <MuiRewardEditor
                    reward={reward}
                    locale={locale}
                    onChange={(next) => editor.updateReward(reward.id, next)}
                    onRemove={() => editor.removeReward(reward.id)}
                  />
                </AccordionDetails>
              </Accordion>
            ))}
            <Button variant="outlined" onClick={() => editor.addReward()}>
              Add reward
            </Button>
          </Stack>
        )}
        {tab === 3 && (
          <MuiMetadataEditor
            {...(config.publicMetadata === undefined && config.metadata === undefined
              ? {}
              : { publicMetadata: config.publicMetadata ?? config.metadata })}
            {...(config.serverMetadata === undefined
              ? {}
              : { serverMetadata: config.serverMetadata })}
            onPublicMetadataChange={(value) => updateMetadata("publicMetadata", value)}
            onServerMetadataChange={(value) => updateMetadata("serverMetadata", value)}
          />
        )}
        {tab === 4 && (
          <ThemeEditor
            theme={config.theme ?? DEFAULT_SHEET_THEME}
            onChange={(theme) => editor.update({ theme })}
          />
        )}
        {showLocalizationPreview && tab === 5 && (
          <MuiLocalizationSplitPreview
            config={config}
            locales={previewLocales}
            {...(dictionary === undefined ? {} : { dictionary })}
            onChange={(next) => editor.setConfig(next)}
          />
        )}
      </Panel>
    </Root>
  );
}

export interface ThemeEditorProps {
  readonly theme: SheetTheme;
  readonly onChange: (theme: SheetTheme) => void;
  readonly slots?: { readonly root?: MuiSlot; readonly field?: MuiSlot; readonly switch?: MuiSlot };
  readonly slotProps?: MuiSlotProps;
}

export function ThemeEditor({ theme, onChange, slots, slotProps }: ThemeEditorProps): ReactNode {
  const updateBackground = (value: string): void => {
    if (value === "") {
      const { backgroundColor: _removed, ...next } = theme;
      onChange(next);
      return;
    }
    onChange({ ...theme, backgroundColor: value });
  };
  const Root = slots?.root ?? Stack;
  const Field = slots?.field ?? TextField;
  const SwitchSlot = slots?.switch ?? Switch;
  return (
    <Root {...(slotProps?.root ?? {})} spacing={2}>
      <Field
        {...(slotProps?.field ?? {})}
        label="Primary color"
        value={theme.primaryColor}
        onChange={(event: ChangeEvent<HTMLInputElement>) =>
          onChange({ ...theme, primaryColor: event.target.value })
        }
      />
      <Field
        {...(slotProps?.field ?? {})}
        label="Background color"
        value={theme.backgroundColor ?? ""}
        onChange={(event: ChangeEvent<HTMLInputElement>) => updateBackground(event.target.value)}
      />
      <FormControlLabel
        control={
          <SwitchSlot
            {...(slotProps?.switch ?? {})}
            checked={theme.slotShape === "circle"}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onChange({ ...theme, slotShape: event.target.checked ? "circle" : "rounded" })
            }
          />
        }
        label="Circular slots"
      />
    </Root>
  );
}

export type { UseAdminRallyEditorReturn, UseStampRallyReturn, UseStampRallySyncState };
