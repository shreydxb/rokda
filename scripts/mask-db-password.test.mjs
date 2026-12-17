import { describe, expect, it } from 'vitest';
import { maskCommands } from './mask-db-password.mjs';

// SHR-445: GitHub hides a secret only where its whole saved value appears,
// so the password inside SUPABASE_DB_URL is masked on its own as well, as a
// second guard behind the scripts' redaction.
describe('maskCommands', () => {
  it('masks the password as written and as decoded', () => {
    expect(maskCommands('postgresql://postgres:synth%40pass@db.example:5432/postgres')).toEqual(['::add-mask::synth%2540pass', '::add-mask::synth@pass']);
  });

  it('masks it once when encoding does not change it', () => {
    expect(maskCommands('postgresql://postgres:synthpass@db.example:5432/postgres')).toEqual(['::add-mask::synthpass']);
  });

  // The scripts refuse this one, but the mask is set from the string as it
  // is, so it covers the whole password, up to the last @.
  it('masks everything between the user and the last @, however it would parse', () => {
    expect(maskCommands('postgresql://postgres:Synth@Tail/Part@db.example:5432/postgres')).toEqual(['::add-mask::Synth@Tail/Part']);
  });

  // The runner unescapes %25, %0D and %0A in a command's value, so each
  // value is escaped first, or "synth%25pass" would register "synth%pass"
  // (reviewer, finding 2).
  it('escapes each value for the runner, so a %25 is masked as written', () => {
    expect(maskCommands('postgresql://postgres:synth%25pass@db.example/postgres')).toEqual(['::add-mask::synth%2525pass', '::add-mask::synth%25pass']);
  });

  it('masks a password that is not valid percent-encoding as written', () => {
    expect(maskCommands('postgresql://postgres:synth%GGpass@db.example/postgres')).toEqual(['::add-mask::synth%25GGpass']);
  });

  it('prints nothing when there is no password to mask', () => {
    expect(maskCommands('postgresql://postgres@db.example/postgres')).toEqual([]);
    expect(maskCommands('')).toEqual([]);
    expect(maskCommands(undefined)).toEqual([]);
  });

  // A mask command ends at a line break, so each line is masked on its own.
  it('masks each line of a password with a line break in it', () => {
    expect(maskCommands('postgresql://postgres:synth\npass@db.example/postgres')).toEqual(['::add-mask::synth', '::add-mask::pass']);
  });
});
