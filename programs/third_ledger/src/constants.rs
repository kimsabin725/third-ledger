pub const CONFIG_SEED: &[u8] = b"config";
pub const PAIR_SEED: &[u8] = b"pair";
pub const VAULT_SEED: &[u8] = b"vault";
pub const NOTE_SEED: &[u8] = b"note";
pub const HASH_SEED: &[u8] = b"hash";
pub const SETTLEMENT_SEED: &[u8] = b"settlement";
pub const VERSION_SEED: &[u8] = b"version";
pub const INSTRUCTION_SEED: &[u8] = b"instruction";
pub const UNIDENTIFIED_SEED: &[u8] = b"unidentified";

pub const PAYEE_WAIT: i64 = 48 * 3600;
pub const ROTATION_WAIT: i64 = 24 * 3600;
pub const PAUSE_SPAN: i64 = 72 * 3600;
pub const SUSPECT_WINDOW: i64 = 7 * 24 * 3600;
