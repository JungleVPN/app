import { Button, Input, Label, ListBox, Select, Switch, TextField } from '@heroui/react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import type { AdminPromoDto, CreatePromoDto } from '@workspace/types';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Paragraph } from '../../../../ui';
import { DeactivatePromoDialog } from './DeactivatePromoDialog';
import {
  emptyPromoForm,
  formToPromoPayload,
  type PromoFormErrors,
  type PromoFormValues,
  promoToForm,
} from './promoFormMapping';

type Props = {
  promo: AdminPromoDto | null;
  onSubmit: (dto: CreatePromoDto) => Promise<void>;
  onCancel: () => void;
};

type Option<T extends string> = { id: T; label: string };

function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  disabled?: boolean;
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <Select
      fullWidth
      isDisabled={disabled}
      selectionMode='single'
      variant={'secondary'}
      value={value}
      onChange={(key) => key !== null && onChange(String(key) as T)}
    >
      <Label>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((option) => (
            <ListBox.Item key={option.id} id={option.id} textValue={option.label}>
              {option.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

function Field({
  label,
  hint,
  error,
  value,
  onChange,
  type = 'text',
  disabled,
  placeholder,
}: {
  label: string;
  hint?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <TextField fullWidth isDisabled={disabled} isInvalid={Boolean(error)} variant={'secondary'}>
      <Label>{label}</Label>
      <Input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {(error ?? hint) && (
        <span className={`text-xs ${error ? 'text-danger' : 'text-muted'}`}>{error ?? hint}</span>
      )}
    </TextField>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch isSelected={checked} onChange={onChange}>
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
      <Switch.Content>
        <Label>{label}</Label>
      </Switch.Content>
    </Switch>
  );
}

export function PromoForm({ promo, onSubmit, onCancel }: Props) {
  const { t } = useTranslation();
  const isEdit = promo !== null;
  const effectLocked = (promo?.redemptionCount ?? 0) > 0;
  const [values, setValues] = useState<PromoFormValues>(
    promo ? promoToForm(promo) : emptyPromoForm,
  );
  const [errors, setErrors] = useState<PromoFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmingDeactivation, setConfirmingDeactivation] = useState(false);

  const set = <K extends keyof PromoFormValues>(key: K, value: PromoFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const errorOf = (key: keyof PromoFormValues) => {
    const code = errors[key];
    return code ? t(`promosAdmin.validation.${code}`) : undefined;
  };

  const handleSubmit = async (deactivationConfirmed = false) => {
    const result = formToPromoPayload(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    if (promo?.active && !values.active && promo.redemptionCount > 0 && !deactivationConfirmed) {
      setConfirmingDeactivation(true);
      return;
    }
    setErrors({});
    setSubmitError(null);
    setIsSaving(true);
    try {
      await onSubmit(result.value);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('promosAdmin.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const effectValueLabel =
    values.effectType === 'bonus_months'
      ? t('promosAdmin.fields.days')
      : values.effectType === 'percentage'
        ? t('promosAdmin.fields.percent')
        : t('promosAdmin.fields.amount');

  const optionsFor = <T extends string>(group: string, ids: readonly T[]): Option<T>[] =>
    ids.map((id) => ({ id, label: t(`promosAdmin.${group}.${id}`) }));

  return (
    <form
      className='flex w-full flex-col gap-4'
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmit();
      }}
    >
      <Field
        label={t('promosAdmin.fields.code')}
        hint={isEdit ? t('promosAdmin.fields.codeHint') : undefined}
        error={errorOf('code')}
        value={values.code}
        disabled={isEdit}
        onChange={(v) => set('code', v)}
      />

      <SelectField
        label={t('promosAdmin.fields.effectType')}
        value={values.effectType}
        disabled={effectLocked}
        options={optionsFor('effect', ['percentage', 'bonus_months', 'fixed_amount'] as const)}
        onChange={(v) => set('effectType', v)}
      />
      <Field
        label={effectValueLabel}
        type='number'
        disabled={effectLocked}
        hint={effectLocked ? t('promosAdmin.effectLocked') : undefined}
        error={errorOf('effectValue')}
        value={values.effectValue}
        onChange={(v) => set('effectValue', v)}
      />
      {values.effectType === 'fixed_amount' && (
        <Field
          label={t('promosAdmin.fields.currency')}
          disabled={effectLocked}
          error={errorOf('currency')}
          value={values.currency}
          onChange={(v) => set('currency', v)}
        />
      )}

      <SelectField
        label={t('promosAdmin.fields.duration')}
        value={values.duration}
        options={optionsFor('duration', ['forever', 'first_payment', 'multiple_months'] as const)}
        onChange={(v) => set('duration', v)}
      />
      {values.duration === 'multiple_months' && (
        <Field
          label={t('promosAdmin.fields.durationMonths')}
          type='number'
          error={errorOf('durationMonths')}
          value={values.durationMonths}
          onChange={(v) => set('durationMonths', v)}
        />
      )}

      <Field
        label={t('promosAdmin.fields.planPeriods')}
        hint={t('promosAdmin.fields.planPeriodsHint')}
        error={errorOf('planPeriods')}
        value={values.planPeriods}
        onChange={(v) => set('planPeriods', v)}
      />

      <Field
        label={t('promosAdmin.fields.startsAt')}
        type='datetime-local'
        value={values.startsAt}
        onChange={(v) => set('startsAt', v)}
      />
      <Field
        label={t('promosAdmin.fields.endsAt')}
        type='datetime-local'
        value={values.endsAt}
        onChange={(v) => set('endsAt', v)}
      />

      <Field
        label={t('promosAdmin.fields.maxRedemptions')}
        hint={t('promosAdmin.fields.maxRedemptionsHint')}
        type='number'
        error={errorOf('maxRedemptions')}
        value={values.maxRedemptions}
        onChange={(v) => set('maxRedemptions', v)}
      />
      <Field
        label={t('promosAdmin.fields.perUserLimit')}
        type='number'
        error={errorOf('perUserLimit')}
        value={values.perUserLimit}
        onChange={(v) => set('perUserLimit', v)}
      />

      <SelectField
        label={t('promosAdmin.fields.eligibility')}
        value={values.eligibility}
        options={optionsFor('eligibility', ['all', 'new', 'expired_only'] as const)}
        onChange={(v) => set('eligibility', v)}
      />
      <SelectField
        label={t('promosAdmin.fields.scope')}
        value={values.scope}
        options={optionsFor('scope', ['global', 'ru', 'all'] as const)}
        onChange={(v) => set('scope', v)}
      />

      <Toggle
        label={t('promosAdmin.fields.featured')}
        checked={values.featured}
        onChange={(v) => set('featured', v)}
      />
      <Toggle
        label={t('promosAdmin.fields.active')}
        checked={values.active}
        onChange={(v) => set('active', v)}
      />

      <fieldset className='flex flex-col gap-2'>
        <legend className='text-sm font-medium'>{t('promosAdmin.fields.metadata')}</legend>
        {values.metadata.map((row, index) => (
          <div key={index} className='flex items-end gap-2'>
            <Field
              label={t('promosAdmin.fields.metadataKey')}
              value={row.key}
              onChange={(v) =>
                set(
                  'metadata',
                  values.metadata.map((r, i) => (i === index ? { ...r, key: v } : r)),
                )
              }
            />
            <Field
              label={t('promosAdmin.fields.metadataValue')}
              value={row.value}
              onChange={(v) =>
                set(
                  'metadata',
                  values.metadata.map((r, i) => (i === index ? { ...r, value: v } : r)),
                )
              }
            />
            <Button
              isIconOnly
              variant='ghost'
              aria-label={t('promosAdmin.fields.removeMetadata')}
              onPress={() =>
                set(
                  'metadata',
                  values.metadata.filter((_, i) => i !== index),
                )
              }
            >
              <IconTrash size={18} stroke={2} />
            </Button>
          </div>
        ))}
        <Button
          variant='secondary'
          onPress={() => set('metadata', [...values.metadata, { key: '', value: '' }])}
        >
          <IconPlus size={16} stroke={2} />
          {t('promosAdmin.fields.addMetadata')}
        </Button>
      </fieldset>

      {submitError && <Paragraph className='text-danger'>{submitError}</Paragraph>}

      <div className='flex gap-2'>
        <Button type='button' variant='secondary' fullWidth onPress={onCancel}>
          {t('promosAdmin.back')}
        </Button>
        <Button type='submit' variant='primary' fullWidth isPending={isSaving}>
          {t(isEdit ? 'promosAdmin.save' : 'promosAdmin.create')}
        </Button>
      </div>
      <DeactivatePromoDialog
        isOpen={confirmingDeactivation}
        code={promo?.code ?? ''}
        redemptionCount={promo?.redemptionCount ?? 0}
        onCancel={() => setConfirmingDeactivation(false)}
        onConfirm={() => {
          setConfirmingDeactivation(false);
          void handleSubmit(true);
        }}
      />
    </form>
  );
}
