use anchor_lang::prelude::*;
use anchor_lang::ProgramData;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::program::ThirdLedger;
use crate::state::*;

fn now() -> Result<i64> {
    Ok(Clock::get()?.unix_timestamp)
}

fn add(a: u64, b: u64) -> Result<u64> {
    a.checked_add(b).ok_or(error!(ErrorCode::Overflow))
}

fn sub(a: u64, b: u64) -> Result<u64> {
    a.checked_sub(b).ok_or(error!(ErrorCode::Overflow))
}

fn vault_out<'info>(
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    to: AccountInfo<'info>,
    pair: &Account<'info, Pair>,
    amount: u64,
) -> Result<()> {
    let seeds: &[&[u8]] = &[PAIR_SEED, pair.debtor.as_ref(), pair.creditor.as_ref(), pair.mint.as_ref(), &[pair.bump]];
    token::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked { from: vault.to_account_info(), mint: mint.to_account_info(), to, authority: pair.to_account_info() },
            &[seeds],
        ),
        amount,
        mint.decimals,
    )
}

fn check_distinct(keys: &[Pubkey]) -> Result<()> {
    for (i, a) in keys.iter().enumerate() {
        require!(*a != Pubkey::default(), ErrorCode::KeyReuse);
        for b in &keys[i + 1..] {
            require!(a != b, ErrorCode::KeyReuse);
        }
    }
    Ok(())
}


#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ ErrorCode::NotUpgradeAuthority)]
    pub program: Program<'info, ThirdLedger>,
    #[account(constraint = program_data.upgrade_authority_address == Some(authority.key()) @ ErrorCode::NotUpgradeAuthority)]
    pub program_data: Account<'info, ProgramData>,
    #[account(init, payer = authority, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize(ctx: Context<Initialize>) -> Result<()> {
    let c = &mut ctx.accounts.config;
    c.usdc_mint = ctx.accounts.usdc_mint.key();
    c.bump = ctx.bumps.config;
    Ok(())
}

#[derive(Accounts)]
pub struct CreatePair<'info> {
    #[account(mut)]
    pub debtor: Signer<'info>,
    /// CHECK: creditor company authority; only its key is stored.
    pub creditor: UncheckedAccount<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(address = config.usdc_mint @ ErrorCode::MintNotAllowed)]
    pub mint: Account<'info, Mint>,
    #[account(init, payer = debtor, space = 8 + Pair::INIT_SPACE, seeds = [PAIR_SEED, debtor.key().as_ref(), creditor.key().as_ref(), mint.key().as_ref()], bump)]
    pub pair: Account<'info, Pair>,
    #[account(init, payer = debtor, seeds = [VAULT_SEED, pair.key().as_ref()], bump, token::mint = mint, token::authority = pair, token::token_program = token_program)]
    pub vault: Account<'info, TokenAccount>,
    #[account(token::mint = mint, token::authority = debtor, constraint = debtor_refund.key() != vault.key() @ ErrorCode::BadRefundAccount)]
    pub debtor_refund: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_pair(ctx: Context<CreatePair>, roles: DebtorRoles, custodian: Pubkey) -> Result<()> {
    let debtor = ctx.accounts.debtor.key();
    let creditor = ctx.accounts.creditor.key();
    check_distinct(&[debtor, creditor, custodian, roles.signer, roles.instructor, roles.approver, roles.payer])?;
    let p = &mut ctx.accounts.pair;
    p.debtor = debtor;
    p.creditor = creditor;
    p.mint = ctx.accounts.mint.key();
    p.vault = ctx.accounts.vault.key();
    p.custodian = custodian;
    p.debtor_refund = ctx.accounts.debtor_refund.key();
    p.active = false;
    p.debtor_roles = roles;
    p.creditor_roles = CreditorRoles { signer_a: Pubkey::default(), signer_b: Pubkey::default() };
    p.payees = vec![];
    p.bump = ctx.bumps.pair;
    p.vault_bump = ctx.bumps.vault;
    Ok(())
}

#[derive(Accounts)]
pub struct AcceptPair<'info> {
    pub creditor: Signer<'info>,
    #[account(mut, has_one = creditor @ ErrorCode::Unauthorized)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_accept_pair(ctx: Context<AcceptPair>, roles: CreditorRoles, payees: Vec<Pubkey>) -> Result<()> {
    let p = &mut ctx.accounts.pair;
    require!(!p.active, ErrorCode::PairAlreadyActive);
    require!(payees.len() <= MAX_PAYEES, ErrorCode::TooMany);
    p.creditor_roles = roles;
    check_distinct(&p.all_keys())?;
    for (i, a) in payees.iter().enumerate() {
        require!(*a != p.vault && *a != Pubkey::default(), ErrorCode::PayeeNotRegistered);
        require!(!payees[i + 1..].contains(a), ErrorCode::DuplicateLine);
    }
    p.payees = payees;
    p.active = true;
    Ok(())
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub debtor: Signer<'info>,
    #[account(mut, has_one = debtor @ ErrorCode::Unauthorized, has_one = vault, has_one = mint @ ErrorCode::MintNotAllowed, constraint = pair.active @ ErrorCode::PairNotActive)]
    pub pair: Account<'info, Pair>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = debtor)]
    pub from: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require!(amount > 0, ErrorCode::ZeroAmount);
    let a = &ctx.accounts;
    token::transfer_checked(
        CpiContext::new(
            a.token_program.key(),
            TransferChecked { from: a.from.to_account_info(), mint: a.mint.to_account_info(), to: a.vault.to_account_info(), authority: a.debtor.to_account_info() },
        ),
        amount,
        a.mint.decimals,
    )?;
    let p = &mut ctx.accounts.pair;
    p.identified = add(p.identified, amount)?;
    Ok(())
}


#[derive(Accounts)]
#[instruction(number: String, kind: NoteKind, amount: u64, file_hash: [u8; 32])]
pub struct RegisterNote<'info> {
    #[account(mut, constraint = pair.is_creditor_signer(&signer.key()) @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(constraint = pair.active @ ErrorCode::PairNotActive)]
    pub pair: Account<'info, Pair>,
    #[account(init_if_needed, payer = signer, space = 8 + Note::INIT_SPACE, seeds = [NOTE_SEED, pair.key().as_ref(), number.as_bytes()], bump)]
    pub note: Account<'info, Note>,
    #[account(init_if_needed, payer = signer, space = 8 + FileHash::INIT_SPACE, seeds = [HASH_SEED, pair.key().as_ref(), file_hash.as_ref()], bump)]
    pub file_hash_record: Account<'info, FileHash>,
    pub system_program: Program<'info, System>,
}

pub fn handle_register_note(ctx: Context<RegisterNote>, number: String, kind: NoteKind, amount: u64, file_hash: [u8; 32]) -> Result<()> {
    require!(number.len() <= MAX_NOTE_NO, ErrorCode::TextTooLong);
    require!(amount > 0, ErrorCode::ZeroAmount);
    // 불변식 6
    require!(ctx.accounts.note.pair == Pubkey::default(), ErrorCode::DuplicateNote);
    require!(ctx.accounts.file_hash_record.note == Pubkey::default(), ErrorCode::DuplicateFileHash);
    let note_key = ctx.accounts.note.key();
    let n = &mut ctx.accounts.note;
    n.pair = ctx.accounts.pair.key();
    n.number = number;
    n.kind = kind;
    n.amount = amount;
    n.file_hash = file_hash;
    n.settlement = Pubkey::default();
    n.bump = ctx.bumps.note;
    let h = &mut ctx.accounts.file_hash_record;
    h.note = note_key;
    h.bump = ctx.bumps.file_hash_record;
    Ok(())
}


#[derive(Accounts)]
pub struct ProposePayee<'info> {
    pub signer_one: Signer<'info>,
    pub signer_two: Signer<'info>,
    #[account(mut, constraint = pair.active @ ErrorCode::PairNotActive)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_propose_payee(ctx: Context<ProposePayee>, account: Pubkey, remove: bool) -> Result<()> {
    let (one, two) = (ctx.accounts.signer_one.key(), ctx.accounts.signer_two.key());
    let p = &mut ctx.accounts.pair;
    // 불변식 10
    require!(one != two && p.is_creditor_signer(&one) && p.is_creditor_signer(&two), ErrorCode::CreditorTwoSignersRequired);
    require!(p.pending_payee.is_none(), ErrorCode::PayeeChangePending);
    if remove {
        require!(p.payees.contains(&account), ErrorCode::PayeeNotRegistered);
    } else {
        require!(account != p.vault && account != Pubkey::default(), ErrorCode::PayeeNotRegistered);
        require!(!p.payees.contains(&account), ErrorCode::DuplicateLine);
        require!(p.payees.len() < MAX_PAYEES, ErrorCode::TooMany);
    }
    p.pending_payee = Some(PendingPayee { account, remove, ready_at: now()? + PAYEE_WAIT });
    Ok(())
}

#[derive(Accounts)]
pub struct ConfirmPayee<'info> {
    #[account(constraint = pair.is_creditor_signer(&signer.key()) @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_confirm_payee(ctx: Context<ConfirmPayee>) -> Result<()> {
    let p = &mut ctx.accounts.pair;
    let pending = p.pending_payee.ok_or(error!(ErrorCode::NoPendingPayee))?;
    require!(now()? >= pending.ready_at, ErrorCode::PayeeChangeWaiting);
    if pending.remove {
        p.payees.retain(|k| *k != pending.account);
    } else {
        require!(p.payees.len() < MAX_PAYEES, ErrorCode::TooMany);
        p.payees.push(pending.account);
    }
    p.pending_payee = None;
    Ok(())
}

#[derive(Accounts)]
pub struct CancelPayee<'info> {
    #[account(constraint = signer.key() == pair.debtor_roles.signer || signer.key() == pair.custodian @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_cancel_payee(ctx: Context<CancelPayee>) -> Result<()> {
    let p = &mut ctx.accounts.pair;
    require!(p.pending_payee.is_some(), ErrorCode::NoPendingPayee);
    p.pending_payee = None;
    Ok(())
}


#[derive(Accounts)]
#[instruction(period: u32)]
pub struct OpenSettlement<'info> {
    #[account(mut, constraint = pair.is_statement_signer(&signer.key()) @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(constraint = pair.active @ ErrorCode::PairNotActive)]
    pub pair: Account<'info, Pair>,
    #[account(init_if_needed, payer = signer, space = 8 + Settlement::INIT_SPACE, seeds = [SETTLEMENT_SEED, pair.key().as_ref(), period.to_le_bytes().as_ref()], bump)]
    pub settlement: Account<'info, Settlement>,
    pub system_program: Program<'info, System>,
}

pub fn handle_open_settlement(ctx: Context<OpenSettlement>, period: u32) -> Result<()> {
    let pair = ctx.accounts.pair.key();
    let s = &mut ctx.accounts.settlement;
    // 불변식 2
    require!(s.pair == Pubkey::default(), ErrorCode::SettlementExists);
    s.pair = pair;
    s.period = period;
    s.current_version = 0;
    s.bump = ctx.bumps.settlement;
    Ok(())
}

#[derive(Accounts)]
#[instruction(number: u16)]
pub struct ProposeStatement<'info> {
    #[account(mut, constraint = pair.is_statement_signer(&signer.key()) @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(constraint = pair.active @ ErrorCode::PairNotActive)]
    pub pair: Account<'info, Pair>,
    #[account(has_one = pair)]
    pub settlement: Account<'info, Settlement>,
    #[account(init_if_needed, payer = signer, space = 8 + Version::INIT_SPACE, seeds = [VERSION_SEED, settlement.key().as_ref(), number.to_le_bytes().as_ref()], bump)]
    pub version: Account<'info, Version>,
    pub system_program: Program<'info, System>,
}

pub fn handle_propose_statement(
    ctx: Context<ProposeStatement>,
    number: u16,
    lines: Vec<Line>,
    payee: Pubkey,
    payable_at: i64,
    method: PayMethod,
    details_hash: [u8; 32],
) -> Result<()> {
    let pair = &ctx.accounts.pair;
    let s = &ctx.accounts.settlement;
    // 불변식 13: 정지가 해제되기 전에는 유출됐을 수 있는 키의 서명을 받지 않는다
    require!(pair.paused_at == 0, ErrorCode::StatementsFrozenUntilResume);
    require!(number == s.current_version.checked_add(1).ok_or(error!(ErrorCode::Overflow))?, ErrorCode::BadVersionNumber);
    let fresh = ctx.accounts.version.settlement == Pubkey::default();
    require!(fresh || ctx.accounts.version.status == VersionStatus::Proposed, ErrorCode::NotProposed);
    // 불변식 7
    require!(method == PayMethod::UsdcOnly, ErrorCode::MethodNotSupported);
    // 불변식 1, 10
    require!(pair.payees.contains(&payee), ErrorCode::PayeeNotRegistered);
    require!(!lines.is_empty(), ErrorCode::ZeroAmount);
    require!(lines.len() <= MAX_LINES, ErrorCode::TooMany);
    let mut total = 0u64;
    for (i, l) in lines.iter().enumerate() {
        require!(l.approved > 0, ErrorCode::ZeroAmount);
        require!(!lines[i + 1..].iter().any(|o| o.note == l.note), ErrorCode::DuplicateLine);
        total = add(total, l.approved)?;
    }
    let t = now()?;
    let debtor_side = ctx.accounts.signer.key() == pair.debtor_roles.signer;
    let v = &mut ctx.accounts.version;
    v.revision = if fresh { 0 } else { v.revision.checked_add(1).ok_or(error!(ErrorCode::Overflow))? };
    v.settlement = s.key();
    v.number = number;
    v.status = VersionStatus::Proposed;
    v.approved_total = total;
    v.held_total = 0;
    v.lines = lines.into_iter().map(|l| Line { note: l.note, approved: l.approved, held: 0 }).collect();
    v.payee = payee;
    v.payable_at = payable_at;
    v.method = method;
    v.details_hash = details_hash;
    v.debtor_signed_at = if debtor_side { t } else { 0 };
    v.creditor_signed_at = if debtor_side { 0 } else { t };
    v.bump = ctx.bumps.version;
    Ok(())
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub struct SignedTerms {
    pub revision: u32,
    pub approved_total: u64,
    pub payee: Pubkey,
    pub payable_at: i64,
    pub details_hash: [u8; 32],
}

#[derive(Accounts)]
#[instruction(number: u16)]
pub struct SignStatement<'info> {
    #[account(constraint = pair.is_statement_signer(&signer.key()) @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
    #[account(mut, has_one = pair)]
    pub settlement: Account<'info, Settlement>,
    #[account(mut, seeds = [VERSION_SEED, settlement.key().as_ref(), number.to_le_bytes().as_ref()], bump = version.bump)]
    pub version: Account<'info, Version>,
    #[account(mut)]
    pub prev_version: Option<Account<'info, Version>>,
}

pub fn handle_sign_statement<'info>(ctx: Context<'info, SignStatement<'info>>, number: u16, terms: SignedTerms) -> Result<()> {
    let t = now()?;
    require!(ctx.accounts.pair.paused_at == 0, ErrorCode::StatementsFrozenUntilResume);
    let signer = ctx.accounts.signer.key();
    let debtor_side = signer == ctx.accounts.pair.debtor_roles.signer;
    let pair_key = ctx.accounts.pair.key();
    let settlement_key = ctx.accounts.settlement.key();
    {
        let v = &mut ctx.accounts.version;
        require!(v.status == VersionStatus::Proposed, ErrorCode::NotProposed);
        require!(number == ctx.accounts.settlement.current_version + 1, ErrorCode::BadVersionNumber);
        // 불변식 1: 서명은 본 내용에만 걸린다
        require!(
            v.revision == terms.revision && v.approved_total == terms.approved_total && v.payee == terms.payee && v.payable_at == terms.payable_at && v.details_hash == terms.details_hash,
            ErrorCode::TermsChanged
        );
        // 불변식 1, 2
        if debtor_side {
            require!(v.debtor_signed_at == 0, ErrorCode::CounterpartySignatureRequired);
            v.debtor_signed_at = t;
        } else {
            require!(v.creditor_signed_at == 0, ErrorCode::CounterpartySignatureRequired);
            v.creditor_signed_at = t;
        }
        if v.debtor_signed_at == 0 || v.creditor_signed_at == 0 {
            return Ok(());
        }
    }

    let lines = ctx.accounts.version.lines.clone();
    require!(ctx.remaining_accounts.len() == lines.len(), ErrorCode::NoteAccountsMismatch);
    for (line, ai) in lines.iter().zip(ctx.remaining_accounts.iter()) {
        require!(ai.key() == line.note && ai.is_writable, ErrorCode::NoteAccountsMismatch);
        let mut note: Account<'info, Note> = Account::try_from(ai)?;
        require!(note.pair == pair_key, ErrorCode::NoteWrongPair);
        require!(note.kind == NoteKind::Service, ErrorCode::NoteKindMismatch);
        require!(line.approved <= note.amount, ErrorCode::LineExceedsNote);
        // 불변식 6
        require!(note.settlement == Pubkey::default() || note.settlement == settlement_key, ErrorCode::NoteAlreadyUsed);
        note.settlement = settlement_key;
        note.exit(&crate::ID)?;
    }

    // 불변식 2: 새 버전 확정과 구버전 종료를 한 트랜잭션에서
    if number > 1 {
        let prev = ctx.accounts.prev_version.as_mut().ok_or(error!(ErrorCode::BadVersionNumber))?;
        require!(prev.settlement == settlement_key && prev.number == number - 1, ErrorCode::BadVersionNumber);
        prev.status = VersionStatus::Closed;
    }

    let approved = ctx.accounts.version.approved_total;
    let s = &mut ctx.accounts.settlement;
    for l in &lines {
        if !s.note_paid.iter().any(|n| n.note == l.note) {
            require!(s.note_paid.len() < MAX_NOTE_PAID, ErrorCode::TooMany);
            s.note_paid.push(NotePaid { note: l.note, paid: 0 });
        }
    }
    s.current_version = number;
    let old = s.outstanding;
    // 불변식 3
    s.outstanding = approved.saturating_sub(s.paid_total);
    s.overpaid = s.paid_total.saturating_sub(approved);
    let new_out = s.outstanding;
    let p = &mut ctx.accounts.pair;
    p.committed = add(sub(p.committed, old)?, new_out)?;
    ctx.accounts.version.status = VersionStatus::Active;
    Ok(())
}

#[derive(Accounts)]
pub struct ResignStatement<'info> {
    pub signer: Signer<'info>,
    pub pair: Account<'info, Pair>,
    #[account(has_one = pair)]
    pub settlement: Account<'info, Settlement>,
    #[account(mut, has_one = settlement)]
    pub version: Account<'info, Version>,
}

pub fn handle_resign_statement(ctx: Context<ResignStatement>) -> Result<()> {
    let p = &ctx.accounts.pair;
    require!(p.paused_at == 0, ErrorCode::StatementsFrozenUntilResume);
    let k = ctx.accounts.signer.key();
    let t = now()?;
    let v = &mut ctx.accounts.version;
    require!(v.status != VersionStatus::Closed, ErrorCode::NotProposed);
    if k == p.debtor_roles.signer {
        require!(v.debtor_signed_at != 0 && p.debtor_suspect(v.debtor_signed_at), ErrorCode::NothingToResign);
        // 불변식 13: 재서명은 정지 뒤 교체된 새 키로만
        require!(k != p.pause_debtor_signer, ErrorCode::LeakedKeyNotRotated);
        v.debtor_signed_at = t;
    } else if p.is_creditor_signer(&k) {
        require!(v.creditor_signed_at != 0 && p.creditor_suspect(v.creditor_signed_at), ErrorCode::NothingToResign);
        require!(k != p.pause_creditor_a && k != p.pause_creditor_b, ErrorCode::LeakedKeyNotRotated);
        v.creditor_signed_at = t;
    } else {
        return err!(ErrorCode::Unauthorized);
    }
    Ok(())
}

#[derive(Accounts)]
pub struct Hold<'info> {
    #[account(constraint = pair.is_statement_signer(&signer.key()) @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    pub pair: Account<'info, Pair>,
    #[account(has_one = pair)]
    pub settlement: Account<'info, Settlement>,
    #[account(mut, has_one = settlement)]
    pub version: Account<'info, Version>,
}

pub fn handle_hold(ctx: Context<Hold>, note: Pubkey, amount: u64) -> Result<()> {
    require!(amount > 0, ErrorCode::ZeroAmount);
    let s = &ctx.accounts.settlement;
    let v = &mut ctx.accounts.version;
    require!(v.status == VersionStatus::Active && v.number == s.current_version, ErrorCode::NoActiveStatement);
    let paid = s.paid_on(&note);
    let line = v.lines.iter_mut().find(|l| l.note == note).ok_or(error!(ErrorCode::NoteNotInStatement))?;
    // 불변식 5
    let room = sub(line.approved.saturating_sub(paid), line.held).unwrap_or(0);
    require!(amount <= room, ErrorCode::HoldExceedsUnpaid);
    line.held = add(line.held, amount)?;
    v.held_total = add(v.held_total, amount)?;
    Ok(())
}


fn check_allocs(allocs: &[Alloc], amount: u64, v: &Version, s: &Settlement) -> Result<()> {
    require!(allocs.len() <= MAX_ALLOCS, ErrorCode::TooMany);
    let mut sum = 0u64;
    for (i, a) in allocs.iter().enumerate() {
        require!(!allocs[i + 1..].iter().any(|o| o.note == a.note), ErrorCode::DuplicateLine);
        let line = v.lines.iter().find(|l| l.note == a.note).ok_or(error!(ErrorCode::NoteNotInStatement))?;
        let limit = line.approved.saturating_sub(line.held).saturating_sub(s.paid_on(&a.note));
        require!(a.amount <= limit, ErrorCode::ExceedsNoteLimit);
        sum = add(sum, a.amount)?;
    }
    require!(sum == amount, ErrorCode::AllocationSumMismatch);
    Ok(())
}

#[derive(Accounts)]
#[instruction(request_no: String)]
pub struct CreateInstruction<'info> {
    #[account(mut, constraint = signer.key() == pair.debtor_roles.instructor @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    pub pair: Account<'info, Pair>,
    #[account(has_one = pair)]
    pub settlement: Account<'info, Settlement>,
    #[account(has_one = settlement)]
    pub version: Account<'info, Version>,
    #[account(init_if_needed, payer = signer, space = 8 + PayInstruction::INIT_SPACE, seeds = [INSTRUCTION_SEED, settlement.key().as_ref(), request_no.as_bytes()], bump)]
    pub instruction: Account<'info, PayInstruction>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_instruction(ctx: Context<CreateInstruction>, request_no: String, amount: u64, allocs: Vec<Alloc>) -> Result<()> {
    require!(request_no.len() <= MAX_REQUEST_NO, ErrorCode::TextTooLong);
    require!(amount > 0, ErrorCode::ZeroAmount);
    // 불변식 4: 지시 키 = (정산 건, 송금 요청 번호)
    require!(ctx.accounts.instruction.settlement == Pubkey::default(), ErrorCode::InstructionExists);
    let s = &ctx.accounts.settlement;
    let v = &ctx.accounts.version;
    require!(v.status == VersionStatus::Active && v.number == s.current_version, ErrorCode::NoActiveStatement);
    check_allocs(&allocs, amount, v, s)?;
    let i = &mut ctx.accounts.instruction;
    i.settlement = s.key();
    i.request_no = request_no;
    i.version = v.number;
    i.amount = amount;
    i.allocs = allocs;
    i.approved = false;
    i.executed = false;
    i.cancelled = false;
    i.bump = ctx.bumps.instruction;
    Ok(())
}

#[derive(Accounts)]
pub struct ApproveInstruction<'info> {
    #[account(constraint = signer.key() == pair.debtor_roles.approver @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    pub pair: Account<'info, Pair>,
    #[account(has_one = pair)]
    pub settlement: Account<'info, Settlement>,
    #[account(mut, has_one = settlement)]
    pub instruction: Account<'info, PayInstruction>,
}

pub fn handle_approve_instruction(ctx: Context<ApproveInstruction>) -> Result<()> {
    let i = &mut ctx.accounts.instruction;
    require!(!i.executed, ErrorCode::InstructionAlreadyExecuted);
    require!(!i.cancelled, ErrorCode::InstructionCancelled);
    i.approved = true;
    Ok(())
}

#[derive(Accounts)]
pub struct CancelInstruction<'info> {
    #[account(constraint = signer.key() == pair.debtor_roles.approver || signer.key() == pair.debtor_roles.instructor @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    pub pair: Account<'info, Pair>,
    #[account(has_one = pair)]
    pub settlement: Account<'info, Settlement>,
    #[account(mut, has_one = settlement)]
    pub instruction: Account<'info, PayInstruction>,
}

pub fn handle_cancel_instruction(ctx: Context<CancelInstruction>) -> Result<()> {
    let i = &mut ctx.accounts.instruction;
    require!(!i.executed, ErrorCode::InstructionAlreadyExecuted);
    i.cancelled = true;
    Ok(())
}

#[derive(Accounts)]
pub struct Pay<'info> {
    #[account(constraint = payer.key() == pair.debtor_roles.payer @ ErrorCode::Unauthorized)]
    pub payer: Signer<'info>,
    #[account(mut, has_one = vault, has_one = mint @ ErrorCode::MintNotAllowed)]
    pub pair: Account<'info, Pair>,
    #[account(mut, has_one = pair)]
    pub settlement: Account<'info, Settlement>,
    #[account(seeds = [VERSION_SEED, settlement.key().as_ref(), instruction.version.to_le_bytes().as_ref()], bump = version.bump)]
    pub version: Account<'info, Version>,
    #[account(mut, has_one = settlement)]
    pub instruction: Account<'info, PayInstruction>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint)]
    pub payee: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_pay(ctx: Context<Pay>) -> Result<()> {
    let t = now()?;
    let a = &ctx.accounts;
    let (p, s, v, i) = (&a.pair, &a.settlement, &a.version, &a.instruction);
    // 불변식 13
    require!(!p.is_paused(t), ErrorCode::Paused);
    require!(!i.cancelled, ErrorCode::InstructionCancelled);
    require!(i.approved, ErrorCode::InstructionNotApproved);
    // 불변식 4: 지시마다 한 번
    require!(!i.executed, ErrorCode::InstructionAlreadyExecuted);
    // 불변식 2: 구버전에 묶인 지시는 종료
    require!(i.version == s.current_version && v.status == VersionStatus::Active, ErrorCode::InstructionVersionClosed);
    // 불변식 3
    require!(t >= v.payable_at, ErrorCode::BeforePayableDate);
    require!(!p.debtor_suspect(v.debtor_signed_at) && !p.creditor_suspect(v.creditor_signed_at), ErrorCode::SuspectStatementNeedsResign);
    require_keys_neq!(a.vault.key(), a.payee.key(), ErrorCode::DuplicateMutableAccount);
    // 불변식 1, 10
    require_keys_eq!(a.payee.key(), v.payee, ErrorCode::PayeeMismatch);
    require!(p.payees.contains(&v.payee), ErrorCode::PayeeNotRegistered);
    // 불변식 3, 5
    let payable = v.approved_total.saturating_sub(s.paid_total).saturating_sub(v.held_total);
    require!(i.amount <= payable, ErrorCode::ExceedsPayable);
    check_allocs(&i.allocs, i.amount, v, s)?;
    // 불변식 9: 미식별 입금과 대신 받은 돈 미송금분은 명세 지급에 쓰지 않는다
    require!(i.amount <= p.identified.saturating_sub(p.collected_outstanding), ErrorCode::InsufficientIdentifiedFunds);

    let amount = i.amount;
    let allocs = i.allocs.clone();
    vault_out(&a.token_program, &a.vault, &a.mint, a.payee.to_account_info(), &a.pair, amount)?;

    let s = &mut ctx.accounts.settlement;
    s.paid_total = add(s.paid_total, amount)?;
    for al in &allocs {
        let np = s.note_paid.iter_mut().find(|n| n.note == al.note).ok_or(error!(ErrorCode::NoteNotInStatement))?;
        np.paid = add(np.paid, al.amount)?;
    }
    s.outstanding = sub(s.outstanding, amount)?;
    let p = &mut ctx.accounts.pair;
    p.committed = sub(p.committed, amount)?;
    p.identified = sub(p.identified, amount)?;
    ctx.accounts.instruction.executed = true;
    Ok(())
}


#[derive(Accounts)]
pub struct RecordCollection<'info> {
    #[account(constraint = signer.key() == pair.debtor_roles.signer @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(constraint = approver.key() == pair.debtor_roles.approver @ ErrorCode::Unauthorized)]
    pub approver: Signer<'info>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
    #[account(mut, has_one = pair @ ErrorCode::NoteWrongPair)]
    pub note: Account<'info, Note>,
}

pub fn handle_record_collection(ctx: Context<RecordCollection>, amount: u64) -> Result<()> {
    require!(amount > 0, ErrorCode::ZeroAmount);
    require!(!ctx.accounts.pair.is_paused(now()?), ErrorCode::Paused);
    let n = &mut ctx.accounts.note;
    require!(n.kind == NoteKind::Collected, ErrorCode::NoteNotCollectedKind);
    let c = add(n.collected, amount)?;
    require!(c <= n.amount, ErrorCode::LineExceedsNote);
    n.collected = c;
    let p = &mut ctx.accounts.pair;
    p.collected_outstanding = add(p.collected_outstanding, amount)?;
    Ok(())
}

#[derive(Accounts)]
pub struct RequestRemittance<'info> {
    #[account(constraint = pair.is_creditor_signer(&signer.key()) @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(mut, has_one = vault, has_one = mint @ ErrorCode::MintNotAllowed)]
    pub pair: Account<'info, Pair>,
    #[account(mut, has_one = pair @ ErrorCode::NoteWrongPair)]
    pub note: Account<'info, Note>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint)]
    pub payee: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_request_remittance(ctx: Context<RequestRemittance>, amount: u64) -> Result<()> {
    require!(amount > 0, ErrorCode::ZeroAmount);
    let a = &ctx.accounts;
    require!(!a.pair.is_paused(now()?), ErrorCode::Paused);
    // 불변식 6
    require!(a.note.settlement == Pubkey::default(), ErrorCode::NoteInStatement);
    require!(a.note.kind == NoteKind::Collected, ErrorCode::NoteNotCollectedKind);
    // 불변식 8
    require!(amount <= sub(a.note.collected, a.note.remitted)?, ErrorCode::ExceedsCollected);
    require_keys_neq!(a.vault.key(), a.payee.key(), ErrorCode::DuplicateMutableAccount);
    require!(a.pair.payees.contains(&a.payee.key()), ErrorCode::PayeeNotRegistered);
    require!(amount <= a.pair.identified.saturating_sub(a.pair.committed), ErrorCode::InsufficientIdentifiedFunds);
    vault_out(&a.token_program, &a.vault, &a.mint, a.payee.to_account_info(), &a.pair, amount)?;
    let n = &mut ctx.accounts.note;
    n.remitted = add(n.remitted, amount)?;
    let p = &mut ctx.accounts.pair;
    p.collected_outstanding = sub(p.collected_outstanding, amount)?;
    p.identified = sub(p.identified, amount)?;
    Ok(())
}


#[derive(Accounts)]
pub struct RecordUnidentified<'info> {
    #[account(mut, constraint = signer.key() == pair.debtor_roles.signer || signer.key() == pair.custodian @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub pair: Account<'info, Pair>,
    pub vault: Account<'info, TokenAccount>,
    #[account(init, payer = signer, space = 8 + Unidentified::INIT_SPACE, seeds = [UNIDENTIFIED_SEED, pair.key().as_ref(), pair.unidentified_count.to_le_bytes().as_ref()], bump)]
    pub record: Account<'info, Unidentified>,
    pub system_program: Program<'info, System>,
}

pub fn handle_record_unidentified(ctx: Context<RecordUnidentified>, source: Pubkey, amount: u64, evidence: [u8; 32]) -> Result<()> {
    require!(amount > 0, ErrorCode::ZeroAmount);
    let p = &ctx.accounts.pair;
    // 불변식 9
    let unrecorded = ctx.accounts.vault.amount.saturating_sub(p.identified).saturating_sub(p.unidentified_recorded);
    require!(amount <= unrecorded, ErrorCode::ExceedsUnidentified);
    require!(source != p.vault, ErrorCode::DuplicateMutableAccount);
    let pair_key = p.key();
    let index = p.unidentified_count;
    let r = &mut ctx.accounts.record;
    r.pair = pair_key;
    r.index = index;
    r.source = source;
    r.amount = amount;
    r.evidence = evidence;
    r.returned = false;
    r.bump = ctx.bumps.record;
    let p = &mut ctx.accounts.pair;
    p.unidentified_count += 1;
    p.unidentified_recorded = add(p.unidentified_recorded, amount)?;
    Ok(())
}

#[derive(Accounts)]
pub struct ReturnUnidentified<'info> {
    #[account(constraint = debtor_signer.key() == pair.debtor_roles.signer @ ErrorCode::Unauthorized)]
    pub debtor_signer: Signer<'info>,
    #[account(constraint = pair.is_creditor_signer(&creditor_signer.key()) @ ErrorCode::Unauthorized)]
    pub creditor_signer: Signer<'info>,
    #[account(mut, has_one = vault, has_one = mint @ ErrorCode::MintNotAllowed)]
    pub pair: Account<'info, Pair>,
    #[account(mut, has_one = pair)]
    pub record: Account<'info, Unidentified>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint)]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_return_unidentified(ctx: Context<ReturnUnidentified>) -> Result<()> {
    let a = &ctx.accounts;
    require!(!a.pair.is_paused(now()?), ErrorCode::Paused);
    require!(!a.record.returned, ErrorCode::AlreadyReturned);
    // 불변식 9
    require_keys_eq!(a.destination.key(), a.record.source, ErrorCode::UnidentifiedSourceMismatch);
    let amount = a.record.amount;
    vault_out(&a.token_program, &a.vault, &a.mint, a.destination.to_account_info(), &a.pair, amount)?;
    ctx.accounts.record.returned = true;
    let p = &mut ctx.accounts.pair;
    p.unidentified_recorded = sub(p.unidentified_recorded, amount)?;
    Ok(())
}


#[derive(Accounts)]
pub struct WithdrawExcess<'info> {
    #[account(constraint = signer.key() == pair.debtor_roles.signer @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(constraint = approver.key() == pair.debtor_roles.approver @ ErrorCode::Unauthorized)]
    pub approver: Signer<'info>,
    #[account(mut, has_one = vault, has_one = mint @ ErrorCode::MintNotAllowed)]
    pub pair: Account<'info, Pair>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw_excess(ctx: Context<WithdrawExcess>, amount: u64) -> Result<()> {
    require!(amount > 0, ErrorCode::ZeroAmount);
    let a = &ctx.accounts;
    require!(!a.pair.is_paused(now()?), ErrorCode::Paused);
    require_keys_eq!(a.destination.key(), a.pair.debtor_refund, ErrorCode::RefundAccountMismatch);
    // 불변식 11: 회수 불가액 = 미결 명세 미지급 승인액 + 대신 받은 돈 미송금 + 미식별 입금
    let excess = a.pair.identified.saturating_sub(a.pair.committed).saturating_sub(a.pair.collected_outstanding);
    require!(amount <= excess, ErrorCode::ExceedsWithdrawable);
    vault_out(&a.token_program, &a.vault, &a.mint, a.destination.to_account_info(), &a.pair, amount)?;
    let p = &mut ctx.accounts.pair;
    p.identified = sub(p.identified, amount)?;
    Ok(())
}


#[derive(Accounts)]
pub struct ProposeRotation<'info> {
    pub authority: Signer<'info>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_propose_rotation(ctx: Context<ProposeRotation>, role: Role, new_key: Pubkey) -> Result<()> {
    let k = ctx.accounts.authority.key();
    let p = &mut ctx.accounts.pair;
    // 불변식 12
    let own = if role.is_debtor() { k == p.debtor } else { k == p.creditor };
    require!(own, ErrorCode::NotOwnCompanyRole);
    require!(new_key != Pubkey::default() && !p.all_keys().contains(&new_key), ErrorCode::KeyReuse);
    let pending = Some(PendingRotation { role, new_key, ready_at: now()? + ROTATION_WAIT });
    let slot = if role.is_debtor() { &mut p.pending_debtor_rotation } else { &mut p.pending_creditor_rotation };
    require!(slot.is_none(), ErrorCode::RotationPending);
    *slot = pending;
    Ok(())
}

#[derive(Accounts)]
pub struct ConfirmRotation<'info> {
    pub authority: Signer<'info>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_confirm_rotation(ctx: Context<ConfirmRotation>, debtor_side: bool) -> Result<()> {
    let k = ctx.accounts.authority.key();
    let p = &mut ctx.accounts.pair;
    require!(if debtor_side { k == p.debtor } else { k == p.creditor }, ErrorCode::NotOwnCompanyRole);
    let pending = if debtor_side { p.pending_debtor_rotation } else { p.pending_creditor_rotation }.ok_or(error!(ErrorCode::NoPendingRotation))?;
    require!(now()? >= pending.ready_at, ErrorCode::RotationWaiting);
    require!(!p.all_keys().contains(&pending.new_key), ErrorCode::KeyReuse);
    p.set_role_key(pending.role, pending.new_key);
    if debtor_side {
        p.pending_debtor_rotation = None;
    } else {
        p.pending_creditor_rotation = None;
    }
    Ok(())
}

#[derive(Accounts)]
pub struct CancelRotation<'info> {
    pub signer: Signer<'info>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_cancel_rotation(ctx: Context<CancelRotation>, debtor_side: bool) -> Result<()> {
    let k = ctx.accounts.signer.key();
    let p = &mut ctx.accounts.pair;
    let counterparty = if debtor_side { p.is_creditor_signer(&k) } else { k == p.debtor_roles.signer };
    require!(counterparty || k == p.custodian, ErrorCode::Unauthorized);
    let slot = if debtor_side { &mut p.pending_debtor_rotation } else { &mut p.pending_creditor_rotation };
    require!(slot.is_some(), ErrorCode::NoPendingRotation);
    *slot = None;
    Ok(())
}


#[derive(Accounts)]
pub struct PauseCtx<'info> {
    #[account(constraint = pair.is_statement_signer(&signer.key()) || signer.key() == pair.custodian @ ErrorCode::Unauthorized)]
    pub signer: Signer<'info>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_pause(ctx: Context<PauseCtx>) -> Result<()> {
    let t = now()?;
    let k = ctx.accounts.signer.key();
    let p = &mut ctx.accounts.pair;
    require!(!p.is_paused(t), ErrorCode::AlreadyPaused);
    if p.paused_at != 0 {
        // 해제 없이 만료된 정지를 같은 사람이 다시 거는 것은 연장이다 (불변식 13)
        require!(k != p.paused_by, ErrorCode::PauseExtensionNeedsOtherSigner);
    } else {
        p.paused_at = t;
        p.pause_debtor_signer = p.debtor_roles.signer;
        p.pause_payer = p.debtor_roles.payer;
        p.pause_creditor_a = p.creditor_roles.signer_a;
        p.pause_creditor_b = p.creditor_roles.signer_b;
    }
    p.pause_until = t + PAUSE_SPAN;
    p.paused_by = k;
    Ok(())
}

pub fn handle_extend_pause(ctx: Context<PauseCtx>) -> Result<()> {
    let t = now()?;
    let k = ctx.accounts.signer.key();
    let p = &mut ctx.accounts.pair;
    require!(p.is_paused(t), ErrorCode::NotPaused);
    // 불변식 13
    require!(k != p.paused_by, ErrorCode::PauseExtensionNeedsOtherSigner);
    p.pause_until = t + PAUSE_SPAN;
    p.paused_by = k;
    Ok(())
}

#[derive(Accounts)]
pub struct Resume<'info> {
    pub debtor_signer: Signer<'info>,
    pub creditor_signer: Signer<'info>,
    pub custodian: Option<Signer<'info>>,
    #[account(mut)]
    pub pair: Account<'info, Pair>,
}

pub fn handle_resume(ctx: Context<Resume>, scope: ResumeScope) -> Result<()> {
    let (d, c) = (ctx.accounts.debtor_signer.key(), ctx.accounts.creditor_signer.key());
    let custodian = ctx.accounts.custodian.as_ref().map(|k| k.key());
    let p = &mut ctx.accounts.pair;
    // 불변식 13
    require!(d == p.debtor_roles.signer && p.is_creditor_signer(&c), ErrorCode::ResumeNeedsBothCompanies);
    require!(p.paused_at != 0, ErrorCode::NotPaused);
    let (from, to) = (p.paused_at - SUSPECT_WINDOW, p.paused_at);
    match scope {
        ResumeScope::NoKeyLeaked => {
            require!(custodian == Some(p.custodian), ErrorCode::CustodianSignatureRequired);
        }
        ResumeScope::PayerKey => {
            require!(p.debtor_roles.payer != p.pause_payer, ErrorCode::LeakedKeyNotRotated);
        }
        ResumeScope::DebtorStatementKey => {
            require!(p.debtor_roles.signer != p.pause_debtor_signer, ErrorCode::LeakedKeyNotRotated);
            let had = p.debtor_suspect_to != 0;
            p.debtor_suspect_from = if had { p.debtor_suspect_from.min(from) } else { from };
            p.debtor_suspect_to = if had { p.debtor_suspect_to.max(to) } else { to };
        }
        ResumeScope::CreditorSignerAKey | ResumeScope::CreditorSignerBKey => {
            let rotated = if scope == ResumeScope::CreditorSignerAKey {
                p.creditor_roles.signer_a != p.pause_creditor_a
            } else {
                p.creditor_roles.signer_b != p.pause_creditor_b
            };
            require!(rotated, ErrorCode::LeakedKeyNotRotated);
            let had = p.creditor_suspect_to != 0;
            p.creditor_suspect_from = if had { p.creditor_suspect_from.min(from) } else { from };
            p.creditor_suspect_to = if had { p.creditor_suspect_to.max(to) } else { to };
        }
    }
    p.paused_at = 0;
    p.pause_until = 0;
    p.paused_by = Pubkey::default();
    Ok(())
}
