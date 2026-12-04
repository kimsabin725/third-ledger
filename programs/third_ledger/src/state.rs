use anchor_lang::prelude::*;

pub const MAX_PAYEES: usize = 4;
pub const MAX_LINES: usize = 8;
pub const MAX_ALLOCS: usize = 8;
pub const MAX_NOTE_PAID: usize = 16;
pub const MAX_NOTE_NO: usize = 32;
pub const MAX_REQUEST_NO: usize = 32;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub usdc_mint: Pubkey,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct DebtorRoles {
    pub signer: Pubkey,
    pub instructor: Pubkey,
    pub approver: Pubkey,
    pub payer: Pubkey,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct CreditorRoles {
    pub signer_a: Pubkey,
    pub signer_b: Pubkey,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Role {
    DebtorSigner,
    Instructor,
    Approver,
    Payer,
    CreditorSignerA,
    CreditorSignerB,
}

impl Role {
    pub fn is_debtor(&self) -> bool {
        matches!(self, Role::DebtorSigner | Role::Instructor | Role::Approver | Role::Payer)
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct PendingRotation {
    pub role: Role,
    pub new_key: Pubkey,
    pub ready_at: i64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct PendingPayee {
    pub account: Pubkey,
    pub remove: bool,
    pub ready_at: i64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum ResumeScope {
    PayerKey,
    DebtorStatementKey,
    CreditorSignerAKey,
    CreditorSignerBKey,
    NoKeyLeaked,
}

#[account]
#[derive(InitSpace)]
pub struct Pair {
    pub debtor: Pubkey,
    pub creditor: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub custodian: Pubkey,
    pub debtor_refund: Pubkey,
    pub active: bool,
    pub debtor_roles: DebtorRoles,
    pub creditor_roles: CreditorRoles,
    #[max_len(MAX_PAYEES)]
    pub payees: Vec<Pubkey>,
    pub pending_payee: Option<PendingPayee>,
    pub pending_debtor_rotation: Option<PendingRotation>,
    pub pending_creditor_rotation: Option<PendingRotation>,
    pub paused_at: i64,
    pub pause_until: i64,
    pub paused_by: Pubkey,
    pub pause_debtor_signer: Pubkey,
    pub pause_payer: Pubkey,
    pub pause_creditor_a: Pubkey,
    pub pause_creditor_b: Pubkey,
    pub debtor_suspect_from: i64,
    pub debtor_suspect_to: i64,
    pub creditor_suspect_from: i64,
    pub creditor_suspect_to: i64,
    pub identified: u64,
    pub committed: u64,
    pub collected_outstanding: u64,
    pub unidentified_recorded: u64,
    pub unidentified_count: u32,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Pair {
    pub fn is_paused(&self, now: i64) -> bool {
        self.paused_at != 0 && now < self.pause_until
    }

    pub fn in_open_episode(&self, signed_at: i64) -> bool {
        self.paused_at != 0 && signed_at >= self.paused_at - crate::constants::SUSPECT_WINDOW && signed_at <= self.paused_at
    }

    pub fn debtor_suspect(&self, signed_at: i64) -> bool {
        self.in_open_episode(signed_at) || (self.debtor_suspect_to != 0 && signed_at >= self.debtor_suspect_from && signed_at <= self.debtor_suspect_to)
    }

    pub fn creditor_suspect(&self, signed_at: i64) -> bool {
        self.in_open_episode(signed_at) || (self.creditor_suspect_to != 0 && signed_at >= self.creditor_suspect_from && signed_at <= self.creditor_suspect_to)
    }

    pub fn is_creditor_signer(&self, k: &Pubkey) -> bool {
        *k == self.creditor_roles.signer_a || *k == self.creditor_roles.signer_b
    }

    pub fn is_statement_signer(&self, k: &Pubkey) -> bool {
        *k == self.debtor_roles.signer || self.is_creditor_signer(k)
    }

    pub fn role_key(&self, role: Role) -> Pubkey {
        match role {
            Role::DebtorSigner => self.debtor_roles.signer,
            Role::Instructor => self.debtor_roles.instructor,
            Role::Approver => self.debtor_roles.approver,
            Role::Payer => self.debtor_roles.payer,
            Role::CreditorSignerA => self.creditor_roles.signer_a,
            Role::CreditorSignerB => self.creditor_roles.signer_b,
        }
    }

    pub fn set_role_key(&mut self, role: Role, k: Pubkey) {
        match role {
            Role::DebtorSigner => self.debtor_roles.signer = k,
            Role::Instructor => self.debtor_roles.instructor = k,
            Role::Approver => self.debtor_roles.approver = k,
            Role::Payer => self.debtor_roles.payer = k,
            Role::CreditorSignerA => self.creditor_roles.signer_a = k,
            Role::CreditorSignerB => self.creditor_roles.signer_b = k,
        }
    }

    pub fn all_keys(&self) -> [Pubkey; 9] {
        [
            self.debtor,
            self.creditor,
            self.custodian,
            self.debtor_roles.signer,
            self.debtor_roles.instructor,
            self.debtor_roles.approver,
            self.debtor_roles.payer,
            self.creditor_roles.signer_a,
            self.creditor_roles.signer_b,
        ]
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum NoteKind {
    Service,
    Collected,
}

#[account]
#[derive(InitSpace)]
pub struct Note {
    pub pair: Pubkey,
    #[max_len(MAX_NOTE_NO)]
    pub number: String,
    pub kind: NoteKind,
    pub amount: u64,
    pub file_hash: [u8; 32],
    pub settlement: Pubkey,
    pub collected: u64,
    pub remitted: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct FileHash {
    pub note: Pubkey,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct NotePaid {
    pub note: Pubkey,
    pub paid: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Settlement {
    pub pair: Pubkey,
    pub period: u32,
    pub current_version: u16,
    pub paid_total: u64,
    pub outstanding: u64,
    pub overpaid: u64,
    #[max_len(MAX_NOTE_PAID)]
    pub note_paid: Vec<NotePaid>,
    pub bump: u8,
}

impl Settlement {
    pub fn paid_on(&self, note: &Pubkey) -> u64 {
        self.note_paid.iter().find(|n| n.note == *note).map(|n| n.paid).unwrap_or(0)
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct Line {
    pub note: Pubkey,
    pub approved: u64,
    pub held: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum VersionStatus {
    Proposed,
    Active,
    Closed,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum PayMethod {
    UsdcOnly,
    Mixed,
}

#[account]
#[derive(InitSpace)]
pub struct Version {
    pub settlement: Pubkey,
    pub number: u16,
    pub status: VersionStatus,
    pub revision: u32,
    pub approved_total: u64,
    pub held_total: u64,
    #[max_len(MAX_LINES)]
    pub lines: Vec<Line>,
    pub payee: Pubkey,
    pub payable_at: i64,
    pub method: PayMethod,
    pub details_hash: [u8; 32],
    pub debtor_signed_at: i64,
    pub creditor_signed_at: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub struct Alloc {
    pub note: Pubkey,
    pub amount: u64,
}

#[account]
#[derive(InitSpace)]
pub struct PayInstruction {
    pub settlement: Pubkey,
    #[max_len(MAX_REQUEST_NO)]
    pub request_no: String,
    pub version: u16,
    pub amount: u64,
    #[max_len(MAX_ALLOCS)]
    pub allocs: Vec<Alloc>,
    pub approved: bool,
    pub executed: bool,
    pub cancelled: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Unidentified {
    pub pair: Pubkey,
    pub index: u32,
    pub source: Pubkey,
    pub amount: u64,
    pub evidence: [u8; 32],
    pub returned: bool,
    pub bump: u8,
}
