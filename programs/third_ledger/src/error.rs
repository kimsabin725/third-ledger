use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("only the upgrade authority can initialize")]
    NotUpgradeAuthority,
    #[msg("mint is not on the allow list")]
    MintNotAllowed,
    #[msg("pair is not active")]
    PairNotActive,
    #[msg("pair already accepted")]
    PairAlreadyActive,
    #[msg("role keys must be distinct")]
    KeyReuse,
    #[msg("signer does not hold this role")]
    Unauthorized,
    #[msg("too many entries")]
    TooMany,
    #[msg("text too long")]
    TextTooLong,
    #[msg("amount must be positive")]
    ZeroAmount,
    #[msg("arithmetic overflow")]
    Overflow,
    #[msg("debit note number already registered")]
    DuplicateNote,
    #[msg("same file hash already registered under another number")]
    DuplicateFileHash,
    #[msg("settlement key already has a statement")]
    SettlementExists,
    #[msg("version number must follow the current version")]
    BadVersionNumber,
    #[msg("only USDC payout is supported")]
    MethodNotSupported,
    #[msg("payee is not on the creditor's registered list")]
    PayeeNotRegistered,
    #[msg("statement is not open for signing")]
    NotProposed,
    #[msg("this company already signed")]
    AlreadySigned,
    #[msg("new version needs the other company's signature")]
    CounterpartySignatureRequired,
    #[msg("note accounts do not match the statement lines")]
    NoteAccountsMismatch,
    #[msg("note belongs to another pair")]
    NoteWrongPair,
    #[msg("note is already used in another settlement")]
    NoteAlreadyUsed,
    #[msg("only service notes go into a statement")]
    NoteKindMismatch,
    #[msg("line amount exceeds the note amount")]
    LineExceedsNote,
    #[msg("duplicate note in lines")]
    DuplicateLine,
    #[msg("no active statement")]
    NoActiveStatement,
    #[msg("instruction already exists for this request number")]
    InstructionExists,
    #[msg("allocations must sum to the instruction amount")]
    AllocationSumMismatch,
    #[msg("note is not in the current statement")]
    NoteNotInStatement,
    #[msg("allocation exceeds the note's approved minus held minus paid")]
    ExceedsNoteLimit,
    #[msg("instruction is not approved")]
    InstructionNotApproved,
    #[msg("instruction already executed")]
    InstructionAlreadyExecuted,
    #[msg("instruction was cancelled")]
    InstructionCancelled,
    #[msg("instruction is bound to a closed statement version")]
    InstructionVersionClosed,
    #[msg("before the payable date")]
    BeforePayableDate,
    #[msg("statement signed in the suspect window must be re-signed")]
    SuspectStatementNeedsResign,
    #[msg("same account passed twice")]
    DuplicateMutableAccount,
    #[msg("payee is not the statement's payee")]
    PayeeMismatch,
    #[msg("amount exceeds today's payable amount")]
    ExceedsPayable,
    #[msg("vault does not hold enough identified funds")]
    InsufficientIdentifiedFunds,
    #[msg("payouts are paused")]
    Paused,
    #[msg("already paused")]
    AlreadyPaused,
    #[msg("not paused")]
    NotPaused,
    #[msg("extension needs a different signer")]
    PauseExtensionNeedsOtherSigner,
    #[msg("resume needs one signer from each company")]
    ResumeNeedsBothCompanies,
    #[msg("hold exceeds the unpaid approved amount")]
    HoldExceedsUnpaid,
    #[msg("note is bound to a statement")]
    NoteInStatement,
    #[msg("note is not a collected-on-behalf item")]
    NoteNotCollectedKind,
    #[msg("amount exceeds recorded collections not yet remitted")]
    ExceedsCollected,
    #[msg("amount exceeds the unrecorded unidentified balance")]
    ExceedsUnidentified,
    #[msg("refund must go to the original source token account")]
    UnidentifiedSourceMismatch,
    #[msg("already returned")]
    AlreadyReturned,
    #[msg("amount exceeds the withdrawable excess")]
    ExceedsWithdrawable,
    #[msg("withdrawal must go to the debtor's registered account")]
    RefundAccountMismatch,
    #[msg("payee change needs both creditor signers")]
    CreditorTwoSignersRequired,
    #[msg("a payee change is already pending")]
    PayeeChangePending,
    #[msg("no pending payee change")]
    NoPendingPayee,
    #[msg("payee change is still in its waiting period")]
    PayeeChangeWaiting,
    #[msg("signer may only rotate its own company's keys")]
    NotOwnCompanyRole,
    #[msg("a key rotation is already pending")]
    RotationPending,
    #[msg("no pending rotation")]
    NoPendingRotation,
    #[msg("rotation is still in its waiting period")]
    RotationWaiting,
    #[msg("two different approvers required")]
    SameSigner,
    #[msg("nothing to re-sign")]
    NothingToResign,
    #[msg("statement terms changed after you reviewed them")]
    TermsChanged,
    #[msg("the leaked key named in the resume scope must be rotated first")]
    LeakedKeyNotRotated,
    #[msg("refund account must be the debtor's own and not the vault")]
    BadRefundAccount,
    #[msg("statements cannot be proposed or signed until both companies resume")]
    StatementsFrozenUntilResume,
    #[msg("resuming without a leaked key needs the custodian's signature too")]
    CustodianSignatureRequired,
}
