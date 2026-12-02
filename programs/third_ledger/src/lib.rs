pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9");

#[program]
pub mod third_ledger {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        instructions::handle_initialize(ctx)
    }

    pub fn create_pair(ctx: Context<CreatePair>, roles: DebtorRoles, custodian: Pubkey) -> Result<()> {
        instructions::handle_create_pair(ctx, roles, custodian)
    }

    pub fn accept_pair(ctx: Context<AcceptPair>, roles: CreditorRoles, payees: Vec<Pubkey>) -> Result<()> {
        instructions::handle_accept_pair(ctx, roles, payees)
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::handle_deposit(ctx, amount)
    }

    pub fn register_note(ctx: Context<RegisterNote>, number: String, kind: NoteKind, amount: u64, file_hash: [u8; 32]) -> Result<()> {
        instructions::handle_register_note(ctx, number, kind, amount, file_hash)
    }

    pub fn propose_payee(ctx: Context<ProposePayee>, account: Pubkey, remove: bool) -> Result<()> {
        instructions::handle_propose_payee(ctx, account, remove)
    }

    pub fn confirm_payee(ctx: Context<ConfirmPayee>) -> Result<()> {
        instructions::handle_confirm_payee(ctx)
    }

    pub fn cancel_payee(ctx: Context<CancelPayee>) -> Result<()> {
        instructions::handle_cancel_payee(ctx)
    }

    pub fn open_settlement(ctx: Context<OpenSettlement>, period: u32) -> Result<()> {
        instructions::handle_open_settlement(ctx, period)
    }

    pub fn propose_statement(
        ctx: Context<ProposeStatement>,
        number: u16,
        lines: Vec<Line>,
        payee: Pubkey,
        payable_at: i64,
        method: PayMethod,
        details_hash: [u8; 32],
    ) -> Result<()> {
        instructions::handle_propose_statement(ctx, number, lines, payee, payable_at, method, details_hash)
    }

    pub fn sign_statement<'info>(ctx: Context<'info, SignStatement<'info>>, number: u16, terms: SignedTerms) -> Result<()> {
        instructions::handle_sign_statement(ctx, number, terms)
    }

    pub fn resign_statement(ctx: Context<ResignStatement>) -> Result<()> {
        instructions::handle_resign_statement(ctx)
    }

    pub fn hold(ctx: Context<Hold>, note: Pubkey, amount: u64) -> Result<()> {
        instructions::handle_hold(ctx, note, amount)
    }

    pub fn create_instruction(ctx: Context<CreateInstruction>, request_no: String, amount: u64, allocs: Vec<Alloc>) -> Result<()> {
        instructions::handle_create_instruction(ctx, request_no, amount, allocs)
    }

    pub fn approve_instruction(ctx: Context<ApproveInstruction>) -> Result<()> {
        instructions::handle_approve_instruction(ctx)
    }

    pub fn cancel_instruction(ctx: Context<CancelInstruction>) -> Result<()> {
        instructions::handle_cancel_instruction(ctx)
    }

    pub fn pay(ctx: Context<Pay>) -> Result<()> {
        instructions::handle_pay(ctx)
    }

    pub fn record_collection(ctx: Context<RecordCollection>, amount: u64) -> Result<()> {
        instructions::handle_record_collection(ctx, amount)
    }

    pub fn request_remittance(ctx: Context<RequestRemittance>, amount: u64) -> Result<()> {
        instructions::handle_request_remittance(ctx, amount)
    }

    pub fn record_unidentified(ctx: Context<RecordUnidentified>, source: Pubkey, amount: u64, evidence: [u8; 32]) -> Result<()> {
        instructions::handle_record_unidentified(ctx, source, amount, evidence)
    }

    pub fn return_unidentified(ctx: Context<ReturnUnidentified>) -> Result<()> {
        instructions::handle_return_unidentified(ctx)
    }

    pub fn withdraw_excess(ctx: Context<WithdrawExcess>, amount: u64) -> Result<()> {
        instructions::handle_withdraw_excess(ctx, amount)
    }

    pub fn propose_rotation(ctx: Context<ProposeRotation>, role: Role, new_key: Pubkey) -> Result<()> {
        instructions::handle_propose_rotation(ctx, role, new_key)
    }

    pub fn confirm_rotation(ctx: Context<ConfirmRotation>, debtor_side: bool) -> Result<()> {
        instructions::handle_confirm_rotation(ctx, debtor_side)
    }

    pub fn cancel_rotation(ctx: Context<CancelRotation>, debtor_side: bool) -> Result<()> {
        instructions::handle_cancel_rotation(ctx, debtor_side)
    }

    pub fn pause(ctx: Context<PauseCtx>) -> Result<()> {
        instructions::handle_pause(ctx)
    }

    pub fn extend_pause(ctx: Context<PauseCtx>) -> Result<()> {
        instructions::handle_extend_pause(ctx)
    }

    pub fn resume(ctx: Context<Resume>, scope: ResumeScope) -> Result<()> {
        instructions::handle_resume(ctx, scope)
    }
}
