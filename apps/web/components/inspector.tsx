'use client';

import {
  distributionSchema,
  settingsSchema,
  trafficProfileSchema,
  type Distribution,
  type TrafficProfile,
} from '@sds/shared';
import type { z } from 'zod';
import { CATALOG } from '@/lib/catalog';
import type { BoxNode, LinkEdge } from '@/lib/diagram';
import { convert, fieldsOf, META, type Field } from '@/lib/fields';
import { useStore } from '@/lib/store';
import { DraftInput, Select, toNumber } from './inputs';
import { NodeHistory } from './sparkline';

const DISTRIBUTIONS = ['constant', 'uniform', 'exponential', 'normal', 'lognormal'] as const;

const firstError = (error: z.ZodError) => error.issues[0]!.message;

const PROFILES: Record<TrafficProfile['type'], TrafficProfile> = {
  steady: { type: 'steady' },
  ramp: { type: 'ramp', startMs: 10_000, endMs: 40_000, multiplier: 3 },
  spike: { type: 'spike', atMs: 15_000, durationMs: 10_000, multiplier: 3 },
  step: { type: 'step', atMs: 20_000, multiplier: 2 },
};
const PROFILE_LABELS: Record<string, { label: string; unit: string }> = {
  startMs: { label: 'Starts at', unit: 'ms' },
  endMs: { label: 'Ends at', unit: 'ms' },
  atMs: { label: 'Starts at', unit: 'ms' },
  durationMs: { label: 'Lasts', unit: 'ms' },
  multiplier: { label: 'Peak rate', unit: '× RPS' },
};

function ProfileField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: TrafficProfile;
  onChange: (value: TrafficProfile) => string | null;
}) {
  return (
    <fieldset className="space-y-2 rounded border border-neutral-800 p-2">
      <legend className="px-1 text-xs text-neutral-300">{label}</legend>
      <Select
        label="Shape"
        value={value.type}
        options={Object.keys(PROFILES)}
        onChange={(type) => onChange(PROFILES[type as TrafficProfile['type']])}
      />
      {Object.entries(value)
        .filter(([key]) => key !== 'type')
        .map(([key, v]) => (
          <DraftInput
            key={`${value.type}-${key}`}
            label={PROFILE_LABELS[key]!.label}
            unit={PROFILE_LABELS[key]!.unit}
            value={String(v)}
            onCommit={(text) => {
              const parsed = trafficProfileSchema.safeParse({ ...value, [key]: toNumber(text) });
              return parsed.success ? onChange(parsed.data) : firstError(parsed.error);
            }}
          />
        ))}
    </fieldset>
  );
}

function DistributionField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Distribution;
  onChange: (value: Distribution) => string | null;
}) {
  const commit = (next: object) => {
    const parsed = distributionSchema.safeParse(next);
    return parsed.success ? onChange(parsed.data) : firstError(parsed.error);
  };
  const parts = Object.entries(value).filter(([key, v]) => key !== 'type' && v !== undefined);
  return (
    <fieldset className="space-y-2 rounded border border-neutral-800 p-2">
      <legend className="px-1 text-xs text-neutral-300">{label}</legend>
      <Select
        label="Distribution"
        value={value.type}
        options={DISTRIBUTIONS}
        onChange={(type) => onChange(convert(value, type as Distribution['type']))}
      />
      {value.type === 'lognormal' && (
        <Select
          label="Spread given as"
          value={value.p99 === undefined ? 'std' : 'p99'}
          options={['p99', 'std']}
          onChange={(spread) =>
            commit({
              type: 'lognormal',
              mean: value.mean,
              ...(spread === 'p99' ? { p99: value.mean * 4 } : { std: value.mean }),
            })
          }
        />
      )}
      {parts.map(([key, v]) => (
        <DraftInput
          key={`${value.type}-${key}`}
          label={key}
          unit="ms"
          value={String(v)}
          onCommit={(text) => commit({ ...value, [key]: toNumber(text) })}
        />
      ))}
    </fieldset>
  );
}

function Fields({
  fields,
  values,
  onChange,
}: {
  fields: Field[];
  values: Record<string, unknown>;
  /** Returns an error message, or null if accepted. */
  onChange: (key: string, value: unknown) => string | null;
}) {
  return fields.map((field) => {
    const { label, unit, scale = 1 } = META[field.key] ?? { label: field.key };
    const value = values[field.key];
    switch (field.kind) {
      case 'enum':
        return (
          <Select
            key={field.key}
            label={label}
            value={String(value)}
            options={field.options}
            onChange={(v) => onChange(field.key, v)}
          />
        );
      case 'distribution':
        return (
          <DistributionField
            key={field.key}
            label={label}
            value={value as Distribution}
            onChange={(v) => onChange(field.key, v)}
          />
        );
      case 'profile':
        return (
          <ProfileField
            key={field.key}
            label={label}
            value={value as TrafficProfile}
            onChange={(v) => onChange(field.key, v)}
          />
        );
      case 'group': {
        const group = value as Record<string, unknown>;
        return (
          <fieldset key={field.key} className="space-y-2 rounded border border-neutral-800 p-2">
            <legend className="px-1 text-xs text-neutral-300">{label}</legend>
            <Fields
              fields={field.fields}
              values={group}
              onChange={(key, v) => onChange(field.key, { ...group, [key]: v })}
            />
          </fieldset>
        );
      }
      case 'number':
        return (
          <DraftInput
            key={field.key}
            label={label}
            unit={unit}
            value={value === undefined ? '' : String(Math.round(Number(value) * scale * 1e6) / 1e6)}
            onCommit={(text) =>
              onChange(
                field.key,
                field.optional && text.trim() === '' ? undefined : toNumber(text) / scale,
              )
            }
          />
        );
    }
  });
}

function NodeForm({ node }: { node: BoxNode }) {
  const updateNode = useStore((s) => s.updateNode);
  const { title, schema, blurb } = CATALOG[node.data.kind];

  const change = (key: string, value: unknown) => {
    const parsed = schema.safeParse({ ...node.data.params, [key]: value });
    if (!parsed.success) return firstError(parsed.error);
    updateNode(node.id, { params: parsed.data as Record<string, unknown> });
    return null;
  };

  return (
    <>
      <header>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-neutral-500">{blurb}</p>
      </header>
      <NodeHistory id={node.id} />
      <DraftInput
        label="Name"
        inputMode="text"
        value={node.data.label ?? ''}
        onCommit={(text) => {
          if (text.length > 80) return 'At most 80 characters';
          updateNode(node.id, { label: text.trim() || undefined });
          return null;
        }}
      />
      <Fields fields={fieldsOf(schema)} values={node.data.params} onChange={change} />
    </>
  );
}

function EdgeForm({ edge }: { edge: LinkEdge }) {
  const updateEdge = useStore((s) => s.updateEdge);
  return (
    <>
      <h2 className="text-sm font-semibold">Connection</h2>
      <p className="text-xs text-neutral-500">
        {edge.source} → {edge.target}
      </p>
      <DistributionField
        label={META.networkLatency!.label}
        value={edge.data!.networkLatency}
        onChange={(networkLatency) => {
          updateEdge(edge.id, { networkLatency });
          return null;
        }}
      />
    </>
  );
}

function SettingsForm() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const field = (key: 'durationMs' | 'warmupMs' | 'windowMs', label: string) => (
    <DraftInput
      label={label}
      unit="ms"
      value={String(settings[key])}
      onCommit={(text) => {
        const parsed = settingsSchema.safeParse({ ...settings, [key]: toNumber(text) });
        if (!parsed.success) return firstError(parsed.error);
        updateSettings({ [key]: parsed.data[key] });
        return null;
      }}
    />
  );
  return (
    <>
      <h2 className="text-sm font-semibold">Simulation settings</h2>
      <p className="text-xs text-neutral-500">Select a box or a connection to edit it.</p>
      {field('durationMs', 'Duration')}
      {field('warmupMs', 'Warm-up (not measured)')}
      {field('windowMs', 'Metrics window')}
    </>
  );
}

export function Inspector() {
  // Both selectors return an existing object or undefined, so drags elsewhere don't re-render this.
  const node = useStore((s) => onlySelected(s.nodes));
  const edge = useStore((s) => onlySelected(s.edges));
  const many = useStore(
    (s) => s.nodes.filter((n) => n.selected).length + s.edges.filter((e) => e.selected).length > 1,
  );

  return (
    <div className="w-72 shrink-0 space-y-3 p-3">
      {many ? (
        <p className="text-sm text-neutral-400">Several items selected. Select one to edit it.</p>
      ) : node ? (
        <NodeForm key={node.id} node={node} />
      ) : edge ? (
        <EdgeForm key={edge.id} edge={edge} />
      ) : (
        <SettingsForm />
      )}
    </div>
  );
}

function onlySelected<T extends { selected?: boolean }>(items: T[]): T | undefined {
  const selected = items.filter((i) => i.selected);
  return selected.length === 1 ? selected[0] : undefined;
}
