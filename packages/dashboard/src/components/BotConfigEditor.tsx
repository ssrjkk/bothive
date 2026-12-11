import React, { useId, useState } from 'react';
import { Button, Input, Space, Typography } from 'antd';

interface BotConfigEditorProps {
  config: Record<string, unknown>;
  onSave: (config: Record<string, unknown>) => Promise<void>;
}

export function BotConfigEditor({ config, onSave }: BotConfigEditorProps) {
  const inputId = useId();
  const statusId = useId();
  const source = JSON.stringify(config, null, 2);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const dirty = draft !== null && draft !== source;

  const save = async () => {
    if (!dirty || saving) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(draft);
    } catch {
      setError('The JSON is invalid. Fix the syntax and try again.');
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      setError('Config must be a JSON object.');
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await onSave(parsed as Record<string, unknown>);
      setDraft(null);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save configuration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bh-config-editor">
      <label htmlFor={inputId}>
        <Typography.Text strong>Config (JSON)</Typography.Text>
      </label>
      <Input.TextArea
        id={inputId}
        aria-describedby={statusId}
        aria-invalid={Boolean(error)}
        rows={8}
        value={draft ?? source}
        readOnly={saving}
        spellCheck={false}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
          setSaved(false);
        }}
        style={{ fontFamily: 'monospace', fontSize: 12.5 }}
      />
      <Space wrap>
        <Button type="primary" onClick={save} disabled={!dirty || saving} loading={saving}>
          Save config
        </Button>
        {dirty && (
          <Button
            disabled={saving}
            onClick={() => {
              setDraft(null);
              setError(null);
              setSaved(false);
            }}
          >
            Discard edits
          </Button>
        )}
      </Space>
      <div id={statusId} aria-live="polite">
        {error ? (
          <Typography.Text type="danger">{error}</Typography.Text>
        ) : (
          <Typography.Text type="secondary">
            {saved
              ? 'Configuration saved.'
              : dirty
                ? 'Unsaved changes.'
                : 'Changes are saved only when you select Save config.'}
          </Typography.Text>
        )}
      </div>
    </div>
  );
}
