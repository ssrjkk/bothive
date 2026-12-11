import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BotConfigEditor } from '../components/BotConfigEditor';

describe('BotConfigEditor', () => {
  it('does not save on blur, validates the draft, and keeps it if saving fails', async () => {
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(new Error('API unavailable'))
      .mockResolvedValueOnce(undefined);
    render(<BotConfigEditor config={{ pollingInterval: 5000 }} onSave={onSave} />);
    const editor = screen.getByRole('textbox', { name: 'Config (JSON)' });
    const save = screen.getByRole('button', { name: 'Save config' });
    expect(save).toBeDisabled();

    fireEvent.change(editor, { target: { value: '[]' } });
    fireEvent.blur(editor);
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(save);
    expect(screen.getByText('Config must be a JSON object.')).toBeInTheDocument();

    fireEvent.change(editor, { target: { value: '{"pollingInterval":9000}' } });
    fireEvent.click(save);
    expect(await screen.findByText('API unavailable')).toBeInTheDocument();
    expect(editor).toHaveValue('{"pollingInterval":9000}');
    expect(onSave).toHaveBeenCalledTimes(1);

    fireEvent.click(save);
    expect(await screen.findByText('Configuration saved.')).toBeInTheDocument();
    expect(onSave).toHaveBeenLastCalledWith({ pollingInterval: 9000 });
  });
});
