mod common;
use common::*;

#[test]
fn scene1_statement_correction_on_handover_day() {
    let mut e = Env::new();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    let vault_before = 2_000 * U;

    let (freight, handling, docs) = e.november();
    assert_eq!(e.version(NOV, 1).approved_total, 2_000 * U);
    e.set_time(DEC1);
    assert_eq!(e.payable(NOV), 0);

    e.instruct(NOV, "R-0", 2_000 * U, &[(freight, 1_000 * U), (handling, 600 * U), (docs, 400 * U)]);
    expect_err(e.pay(NOV, "R-0"), "BeforePayableDate");
    e.cancel(NOV, "R-0").unwrap();

    e.set_time(DEC31 + 3_600);
    e.instruct(NOV, "R-1", 800 * U, &[(handling, 600 * U), (docs, 200 * U)]);
    e.pay(NOV, "R-1").unwrap();
    assert_eq!(e.settlement(NOV).paid_total, 800 * U);
    assert_eq!(e.payable(NOV), 1_200 * U);

    e.instruct(NOV, "R-2", 700 * U, &[(freight, 700 * U)]);

    e.hold_as(&d, NOV, freight, 700 * U).unwrap();
    assert_eq!(e.version(NOV, 1).held_total, 700 * U);
    assert_eq!(e.payable(NOV), 500 * U);

    e.propose(&a, NOV, 2, &[(freight, 300 * U), (handling, 600 * U), (docs, 400 * U)], DEC31).unwrap();
    e.sign(&d, NOV, 2).unwrap();
    let v2 = e.version(NOV, 2);
    assert_eq!((v2.approved_total, v2.held_total), (1_300 * U, 0));
    assert_eq!(e.settlement(NOV).paid_total, 800 * U);
    assert_eq!(e.payable(NOV), 500 * U);
    assert_eq!(e.version(NOV, 1).status, VersionStatus::Closed);

    let before = e.balance(&e.vault);
    expect_err(e.pay(NOV, "R-2"), "InstructionVersionClosed");
    assert_eq!(e.balance(&e.vault), before);

    e.instruct(NOV, "R-3", 300 * U, &[(freight, 300 * U)]);
    let i = e.instructor.insecure_clone();
    expect_err(e.create_as(&i, NOV, "R-3", 300 * U, &[(freight, 300 * U)]), "InstructionExists");
    e.pay(NOV, "R-3").unwrap();
    expect_err(e.pay(NOV, "R-3"), "InstructionAlreadyExecuted");
    assert_eq!(e.payable(NOV), 200 * U);

    e.instruct(NOV, "R-4", 200 * U, &[(docs, 200 * U)]);
    e.pay(NOV, "R-4").unwrap();
    let s = e.settlement(NOV);
    let alloc_sum: u64 = s.note_paid.iter().map(|n| n.paid).sum();
    let vault_out = vault_before - e.balance(&e.vault);
    assert_eq!(vault_out, 1_300 * U);
    assert_eq!(s.paid_total, 1_300 * U);
    assert_eq!(alloc_sum, 1_300 * U);
    assert_eq!(e.balance(&e.a1), 1_300 * U);
    assert_eq!((s.paid_on(&freight), s.paid_on(&handling), s.paid_on(&docs)), (300 * U, 600 * U, 400 * U));

    e.propose(&d, NOV, 3, &[(freight, 300 * U), (handling, 600 * U), (docs, 100 * U)], DEC31).unwrap();
    expect_err(e.sign(&d, NOV, 3), "CounterpartySignatureRequired");
    assert_eq!(e.settlement(NOV).current_version, 2);
}


#[test]
fn scene2_leaked_payer_key() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31 + 3_600);
    e.instruct(NOV, "R-1", 500 * U, &[(freight, 500 * U)]);
    let leaked = e.payer.insecure_clone();
    let (_, thief_acct) = e.attacker();

    expect_err(e.pay_to_as(&leaked, NOV, "R-1", thief_acct), "PayeeMismatch");
    expect_err(e.propose_payee(&leaked, &leaked, thief_acct, false), "CreditorTwoSignersRequired");
    expect_err(e.propose(&leaked, NOV, 2, &[(freight, 1_000 * U)], DEC31), "Unauthorized");
    e.instruct(NOV, "R-2", 100 * U, &[(freight, 100 * U)]);
    let i = e.instructor.insecure_clone();
    e.create_as(&i, NOV, "R-9", 100 * U, &[(freight, 100 * U)]).unwrap();
    expect_err(e.approve_as(&leaked, NOV, "R-9"), "Unauthorized");
    let a1 = e.a1;
    e.pay_to_as(&leaked, NOV, "R-1", a1).unwrap();
    assert_eq!(e.balance(&e.a1), 500 * U);
    assert_eq!(e.balance(&thief_acct), 0);

    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    expect_err(e.pay(NOV, "R-2"), "Paused");
    let new_payer = Keypair::new();
    let debtor = e.debtor.insecure_clone();
    e.rotate_as(&debtor, Role::Payer, new_payer.pubkey()).unwrap();
    expect_err(e.confirm_rotation_as(&debtor, true), "RotationWaiting");
    e.warp(ROTATION_WAIT);
    e.confirm_rotation_as(&debtor, true).unwrap();
    e.svm.airdrop(&new_payer.pubkey(), 1_000_000_000).unwrap();
    expect_err(e.pay_to_as(&new_payer, NOV, "R-2", a1), "Paused");
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.resume_as(&d, &a, ResumeScope::PayerKey).unwrap();
    expect_err(e.pay_to_as(&leaked, NOV, "R-2", a1), "Unauthorized");
    e.pay_to_as(&new_payer, NOV, "R-2", a1).unwrap();
    assert_eq!(e.balance(&e.a1), 600 * U);
}

#[test]
fn scene2_variant_leaked_statement_key_cannot_redirect() {
    let mut e = Env::new();
    e.november();
    let leaked = e.d_signer.insecure_clone();
    let (_, thief_acct) = e.attacker();
    let next = e.note("DN-1201", 900 * U);
    e.open(DEC).unwrap();
    expect_err(e.propose_full(&leaked, DEC, 1, &[(next, 900 * U)], thief_acct, DEC31, PayMethod::UsdcOnly), "PayeeNotRegistered");
    e.propose(&leaked, DEC, 1, &[(next, 900 * U)], DEC31).unwrap();
    expect_err(e.sign(&leaked, DEC, 1), "CounterpartySignatureRequired");
    assert_eq!(e.settlement(DEC).current_version, 0);
}


#[test]
fn inv01_both_companies_sign_v1_and_payee_from_creditor_list() {
    let mut e = Env::new();
    let n = e.note("DN-1", 100 * U);
    e.open(NOV).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.propose(&d, NOV, 1, &[(n, 100 * U)], DEC1).unwrap();
    assert_eq!(e.settlement(NOV).current_version, 0);
    e.sign(&a, NOV, 1).unwrap();
    let v = e.version(NOV, 1);
    assert_eq!((v.status, v.payee), (VersionStatus::Active, e.a1));
}

#[test]
fn inv02_new_version_inherits_history_and_closes_old() {
    let mut e = Env::new();
    let (freight, handling, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 600 * U, &[(handling, 600 * U)]);
    e.pay(NOV, "R-1").unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.propose(&d, NOV, 2, &[(freight, 900 * U), (handling, 600 * U)], DEC31).unwrap();
    e.sign(&a, NOV, 2).unwrap();
    assert_eq!(e.version(NOV, 1).status, VersionStatus::Closed);
    assert_eq!(e.settlement(NOV).paid_total, 600 * U);
    assert_eq!(e.payable(NOV), 900 * U);
}

#[test]
fn inv03_payable_is_approved_minus_paid_minus_held_after_date() {
    let mut e = Env::new();
    let (freight, _, docs) = e.november();
    assert_eq!(e.payable(NOV), 0);
    e.set_time(DEC31);
    assert_eq!(e.payable(NOV), 2_000 * U);
    e.instruct(NOV, "R-1", 400 * U, &[(docs, 400 * U)]);
    e.pay(NOV, "R-1").unwrap();
    let d = e.d_signer.insecure_clone();
    e.hold_as(&d, NOV, freight, 100 * U).unwrap();
    assert_eq!(e.payable(NOV), 1_500 * U);
}

#[test]
fn inv04_instruction_pays_once_with_matching_allocations() {
    let mut e = Env::new();
    let (freight, handling, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 700 * U, &[(freight, 500 * U), (handling, 200 * U)]);
    e.pay(NOV, "R-1").unwrap();
    let s = e.settlement(NOV);
    assert_eq!((s.paid_on(&freight), s.paid_on(&handling)), (500 * U, 200 * U));
    let i: PayInstruction = e.load(&e.instr_pda(NOV, "R-1"));
    assert!(i.executed);
}

#[test]
fn inv05_hold_keeps_original_approval_and_new_version_clears_it() {
    let mut e = Env::new();
    let (freight, handling, docs) = e.november();
    let a = e.c_a.insecure_clone();
    e.hold_as(&a, NOV, freight, 300 * U).unwrap();
    let v1 = e.version(NOV, 1);
    assert_eq!((v1.approved_total, v1.held_total), (2_000 * U, 300 * U));
    let d = e.d_signer.insecure_clone();
    e.propose(&d, NOV, 2, &[(freight, 700 * U), (handling, 600 * U), (docs, 400 * U)], DEC31).unwrap();
    e.sign(&a, NOV, 2).unwrap();
    assert_eq!(e.version(NOV, 2).held_total, 0);
    assert_eq!(e.version(NOV, 1).approved_total, 2_000 * U);
}

#[test]
fn inv06_note_registered_once_and_bound_to_one_settlement() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    let n: Note = e.load(&freight);
    assert_eq!(n.settlement, e.settlement_pda(NOV));
    assert_eq!(n.number, "DN-1101");
}

#[test]
fn inv07_usdc_only_statement_is_accepted_and_mixed_is_not() {
    let mut e = Env::new();
    let n = e.note("DN-1", 100 * U);
    e.open(NOV).unwrap();
    let (a, a1) = (e.c_a.insecure_clone(), e.a1);
    expect_err(e.propose_full(&a, NOV, 1, &[(n, 100 * U)], a1, DEC1, PayMethod::Mixed), "MethodNotSupported");
    e.propose_full(&a, NOV, 1, &[(n, 100 * U)], a1, DEC1, PayMethod::UsdcOnly).unwrap();
    assert_eq!(e.version(NOV, 1).method, PayMethod::UsdcOnly);
}

#[test]
fn inv08_remittance_within_recorded_collection() {
    let mut e = Env::new();
    let a = e.c_a.insecure_clone();
    e.note_as(&a, "COD-1", NoteKind::Collected, 30_000 * U, h("cod")).unwrap();
    let cod = e.note_pda("COD-1");
    e.record_collection(cod, 3_000 * U).unwrap();
    e.deposit(3_000 * U).unwrap();
    e.remit(cod, 2_000 * U).unwrap();
    e.remit(cod, 1_000 * U).unwrap();
    assert_eq!(e.balance(&e.a1), 3_000 * U);
    assert_eq!(e.pair_state().collected_outstanding, 0);
}

#[test]
fn inv09_unidentified_deposit_kept_apart_and_returned_to_source() {
    let mut e = Env::new();
    let (stranger, src) = e.attacker();
    let d = e.deployer.insecure_clone();
    let ix = spl::instruction::mint_to(&spl::ID, &e.usdc, &src, &d.pubkey(), &[], 250 * U).unwrap();
    e.send(&[ix], &[&d]).unwrap();
    e.direct_transfer(&stranger, src, 250 * U);
    assert_eq!(e.pair_state().identified, 0);
    let rec = e.record_unidentified(src, 250 * U).unwrap();
    let recorded: Unidentified = e.load(&rec);
    assert_eq!(recorded.source, src);
    // 기록자가 제출한 고정값이다. 실제 입금 트랜잭션에서 얻은 값이 아니다.
    assert_eq!(recorded.evidence, h("tx"));
    e.return_unidentified(rec, src).unwrap();
    assert_eq!(e.balance(&src), 250 * U);
}

#[test]
fn inv10_payee_change_by_two_creditor_signers_after_48h() {
    let mut e = Env::new();
    let creditor = e.creditor.pubkey();
    let a2 = e.token_account_of(&e.usdc.clone(), &Pubkey::new_unique(), 0);
    let _ = creditor;
    let (a, b) = (e.c_a.insecure_clone(), e.c_b.insecure_clone());
    e.propose_payee(&a, &b, a2, false).unwrap();
    e.warp(PAYEE_WAIT);
    e.confirm_payee().unwrap();
    assert!(e.pair_state().payees.contains(&a2));
    e.propose_payee(&a, &b, a2, true).unwrap();
    let custodian = e.custodian.insecure_clone();
    e.cancel_payee_as(&custodian).unwrap();
    assert!(e.pair_state().payees.contains(&a2));
}

#[test]
fn inv11_debtor_withdraws_only_excess() {
    let mut e = Env::new();
    e.november();
    e.deposit(500 * U).unwrap();
    let refund = e.refund;
    let before = e.balance(&refund);
    e.withdraw(500 * U, refund).unwrap();
    assert_eq!(e.balance(&refund), before + 500 * U);
    assert_eq!(e.balance(&e.vault), 2_000 * U);
}

#[test]
fn inv12_each_company_rotates_its_own_keys_after_24h() {
    let mut e = Env::new();
    let (creditor, new_a) = (e.creditor.insecure_clone(), Keypair::new());
    e.rotate_as(&creditor, Role::CreditorSignerA, new_a.pubkey()).unwrap();
    e.warp(ROTATION_WAIT);
    e.confirm_rotation_as(&creditor, false).unwrap();
    assert_eq!(e.pair_state().creditor_roles.signer_a, new_a.pubkey());
    let (debtor, k) = (e.debtor.insecure_clone(), Keypair::new());
    e.rotate_as(&debtor, Role::Approver, k.pubkey()).unwrap();
    let b = e.c_b.insecure_clone();
    e.cancel_rotation_as(&b, true).unwrap();
    assert_eq!(e.pair_state().pending_debtor_rotation, None);
}

#[test]
fn inv13_pause_lasts_72h_extension_and_both_company_resume() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 100 * U, &[(freight, 100 * U)]);
    let (a, b, d) = (e.c_a.insecure_clone(), e.c_b.insecure_clone(), e.d_signer.insecure_clone());
    e.pause_as(&a).unwrap();
    e.warp(PAUSE_SPAN - 10);
    e.extend_as(&b).unwrap();
    e.warp(20);
    expect_err(e.pay(NOV, "R-1"), "Paused");
    let custodian = e.custodian.insecure_clone();
    e.resume_full(&d, &a, Some(&custodian), ResumeScope::NoKeyLeaked).unwrap();
    e.pay(NOV, "R-1").unwrap();
}

#[test]
fn inv14_initialize_requires_upgrade_authority() {
    let mut e = Env::new();
    let c: Config = e.load(&e.config);
    assert_eq!(c.usdc_mint, e.usdc);
    let mut empty = e.svm.get_account(&e.config).unwrap();
    empty.lamports = 0;
    empty.data = vec![];
    empty.owner = system_program::ID;
    e.svm.set_account(e.config, empty).unwrap();
    let (stranger, _) = e.attacker();
    let init = |e: &Env, who: &Keypair| {
        e.ix(
            third_ledger::instruction::Initialize {},
            third_ledger::accounts::Initialize {
                authority: who.pubkey(),
                program: e.pid,
                program_data: programdata(&e.pid),
                config: e.config,
                usdc_mint: e.usdc,
                system_program: system_program::ID,
            },
        )
    };
    let ix = init(&e, &stranger);
    expect_err(e.send(&[ix], &[&stranger]), "NotUpgradeAuthority");
    let d = e.deployer.insecure_clone();
    let ix = init(&e, &d);
    e.send(&[ix], &[&d]).unwrap();
}


#[test]
fn t01_pay_before_payable_date_rejected() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31 - 1);
    e.instruct(NOV, "R-1", 100 * U, &[(freight, 100 * U)]);
    expect_err(e.pay(NOV, "R-1"), "BeforePayableDate");
}

#[test]
fn t02_pay_over_payable_or_into_held_amount_rejected() {
    let mut e = Env::new();
    let (freight, handling, docs) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 1_500 * U, &[(freight, 1_000 * U), (handling, 500 * U)]);
    e.instruct(NOV, "R-2", 500 * U, &[(docs, 400 * U), (handling, 100 * U)]);
    e.pay(NOV, "R-1").unwrap();
    let d = e.d_signer.insecure_clone();
    e.hold_as(&d, NOV, docs, 100 * U).unwrap();
    expect_err(e.pay(NOV, "R-2"), "ExceedsPayable");
}

#[test]
fn t03_pay_to_another_statement_payee_rejected() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    let a2 = e.token_account_of(&e.usdc.clone(), &Pubkey::new_unique(), 0);
    let (a, b) = (e.c_a.insecure_clone(), e.c_b.insecure_clone());
    e.propose_payee(&a, &b, a2, false).unwrap();
    e.warp(PAYEE_WAIT);
    e.confirm_payee().unwrap();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 100 * U, &[(freight, 100 * U)]);
    let p = e.payer.insecure_clone();
    expect_err(e.pay_to_as(&p, NOV, "R-1", a2), "PayeeMismatch");
}

#[test]
fn t04_old_version_instruction_moves_nothing() {
    let mut e = Env::new();
    let (freight, handling, docs) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-2", 700 * U, &[(freight, 700 * U)]);
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.propose(&d, NOV, 2, &[(freight, 900 * U), (handling, 600 * U), (docs, 400 * U)], DEC31).unwrap();
    e.sign(&a, NOV, 2).unwrap();
    let before = e.balance(&e.vault);
    expect_err(e.pay(NOV, "R-2"), "InstructionVersionClosed");
    assert_eq!(e.balance(&e.vault), before);
}

#[test]
fn t05_unapproved_instruction_rejected() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31);
    let i = e.instructor.insecure_clone();
    e.create_as(&i, NOV, "R-1", 100 * U, &[(freight, 100 * U)]).unwrap();
    expect_err(e.pay(NOV, "R-1"), "InstructionNotApproved");
    expect_err(e.approve_as(&i, NOV, "R-1"), "Unauthorized");
}

#[test]
fn t06_same_request_processed_twice_pays_once() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-3", 300 * U, &[(freight, 300 * U)]);
    let i = e.instructor.insecure_clone();
    expect_err(e.create_as(&i, NOV, "R-3", 300 * U, &[(freight, 300 * U)]), "InstructionExists");
    e.pay(NOV, "R-3").unwrap();
    expect_err(e.pay(NOV, "R-3"), "InstructionAlreadyExecuted");
    assert_eq!(e.balance(&e.a1), 300 * U);
}

#[test]
fn t07_separately_approved_second_instruction_pays() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-3", 300 * U, &[(freight, 300 * U)]);
    e.instruct(NOV, "R-4", 300 * U, &[(freight, 300 * U)]);
    e.pay(NOV, "R-3").unwrap();
    e.pay(NOV, "R-4").unwrap();
    assert_eq!(e.balance(&e.a1), 600 * U);
}

#[test]
fn t08_concurrent_instructions_cannot_exceed_payable() {
    let mut e = Env::new();
    let (freight, handling, docs) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 1_200 * U, &[(freight, 1_000 * U), (handling, 200 * U)]);
    e.instruct(NOV, "R-2", 1_000 * U, &[(handling, 400 * U), (docs, 400 * U), (freight, 200 * U)]);
    let p = e.payer.insecure_clone();
    let ixs = [e.pay_ix(&p.pubkey(), NOV, "R-1", e.a1, e.usdc), e.pay_ix(&p.pubkey(), NOV, "R-2", e.a1, e.usdc)];
    expect_err(e.send(&ixs, &[&p]), "ExceedsPayable");
    e.pay(NOV, "R-1").unwrap();
    expect_err(e.pay(NOV, "R-2"), "ExceedsPayable");
    assert!(e.settlement(NOV).paid_total <= 2_000 * U);
}

#[test]
fn t09_version_below_paid_shows_zero_and_overpayment() {
    let mut e = Env::new();
    let (freight, handling, docs) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 1_500 * U, &[(freight, 1_000 * U), (handling, 500 * U)]);
    e.pay(NOV, "R-1").unwrap();
    e.instruct(NOV, "R-2", 100 * U, &[(docs, 100 * U)]);
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.propose(&d, NOV, 2, &[(freight, 600 * U), (handling, 500 * U), (docs, 100 * U)], DEC31).unwrap();
    e.sign(&a, NOV, 2).unwrap();
    assert_eq!(e.payable(NOV), 0);
    assert_eq!(e.settlement(NOV).overpaid, 300 * U);
    e.instruct(NOV, "R-3", 100 * U, &[(docs, 100 * U)]);
    expect_err(e.pay(NOV, "R-3"), "ExceedsPayable");
}

#[test]
fn t10_leaked_payer_key_cannot_redirect_change_payee_or_sign() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 100 * U, &[(freight, 100 * U)]);
    let p = e.payer.insecure_clone();
    let (_, thief) = e.attacker();
    expect_err(e.pay_to_as(&p, NOV, "R-1", thief), "PayeeMismatch");
    expect_err(e.propose_payee(&p, &p, thief, false), "CreditorTwoSignersRequired");
    expect_err(e.propose(&p, NOV, 2, &[(freight, 1_000 * U)], DEC31), "Unauthorized");
    let v = e.version(NOV, 1);
    let _ = v;
    e.propose(&e.c_a.insecure_clone(), NOV, 2, &[(freight, 900 * U)], DEC31).unwrap();
    expect_err(e.sign(&p, NOV, 2), "Unauthorized");
}

#[test]
fn t11_single_creditor_signer_or_early_confirm_rejected() {
    let mut e = Env::new();
    let a2 = e.token_account_of(&e.usdc.clone(), &Pubkey::new_unique(), 0);
    let (a, b) = (e.c_a.insecure_clone(), e.c_b.insecure_clone());
    expect_err(e.propose_payee(&a, &a, a2, false), "CreditorTwoSignersRequired");
    e.propose_payee(&a, &b, a2, false).unwrap();
    e.warp(PAYEE_WAIT - 1);
    expect_err(e.confirm_payee(), "PayeeChangeWaiting");
    assert!(!e.pair_state().payees.contains(&a2));
}

#[test]
fn t12_pay_while_paused_or_one_company_resume_rejected() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 100 * U, &[(freight, 100 * U)]);
    let (d, a, b) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone(), e.c_b.insecure_clone());
    e.pause_as(&d).unwrap();
    expect_err(e.pay(NOV, "R-1"), "Paused");
    expect_err(e.resume_as(&a, &b, ResumeScope::PayerKey), "ResumeNeedsBothCompanies");
    expect_err(e.resume_as(&d, &d, ResumeScope::PayerKey), "ResumeNeedsBothCompanies");
    expect_err(e.pay(NOV, "R-1"), "Paused");
}

#[test]
fn t13_suspect_window_statement_needs_resign() {
    let mut e = Env::new();
    let n = e.note("DN-1201", 900 * U);
    e.open(DEC).unwrap();
    e.deposit(900 * U).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.set_time(DEC31 - 2 * 86_400);
    e.propose(&d, DEC, 1, &[(n, 900 * U)], DEC31).unwrap();
    e.sign(&a, DEC, 1).unwrap();
    e.set_time(DEC31);
    e.instruct(DEC, "R-1", 900 * U, &[(n, 900 * U)]);
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    expect_err(e.resume_as(&d, &a, ResumeScope::DebtorStatementKey), "LeakedKeyNotRotated");
    let (debtor, new_signer) = (e.debtor.insecure_clone(), Keypair::new());
    e.svm.airdrop(&new_signer.pubkey(), 1_000_000_000).unwrap();
    e.rotate_as(&debtor, Role::DebtorSigner, new_signer.pubkey()).unwrap();
    e.warp(ROTATION_WAIT);
    e.confirm_rotation_as(&debtor, true).unwrap();
    e.resume_as(&new_signer, &a, ResumeScope::DebtorStatementKey).unwrap();
    expect_err(e.pay(DEC, "R-1"), "SuspectStatementNeedsResign");
    expect_err(e.resign_as(&d, DEC, 1), "Unauthorized");
    e.resign_as(&new_signer, DEC, 1).unwrap();
    e.pay(DEC, "R-1").unwrap();
}

#[test]
fn tm_two_debtor_incidents_include_dates_between_the_windows() {
    let mut e = Env::new();
    let debtor = e.debtor.insecure_clone();
    let creditor_signer = e.c_a.insecure_clone();
    let custodian = e.custodian.insecure_clone();
    let first = DEC1;
    let second = DEC31;
    let between = first + 10 * 86_400;
    assert!(first < between && between < second - SUSPECT_WINDOW);

    for incident in [first, second] {
        e.set_time(incident);
        e.pause_as(&custodian).unwrap();
        let replacement = Keypair::new();
        e.svm.airdrop(&replacement.pubkey(), 1_000_000_000).unwrap();
        e.rotate_as(&debtor, Role::DebtorSigner, replacement.pubkey()).unwrap();
        e.warp(ROTATION_WAIT);
        e.confirm_rotation_as(&debtor, true).unwrap();
        e.resume_as(&replacement, &creditor_signer, ResumeScope::DebtorStatementKey).unwrap();

        let pair = e.pair_state();
        assert_eq!(pair.paused_at, 0);
        assert_eq!(pair.debtor_suspect_from, first - SUSPECT_WINDOW);
        assert_eq!(pair.debtor_suspect_to, incident);
        assert_eq!(pair.debtor_suspect(between), incident == second);
        assert!(!pair.creditor_suspect(between));
    }
}

#[test]
fn t14_note_in_statement_cannot_be_paid_individually() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    expect_err(e.record_collection(freight, 1 * U), "NoteNotCollectedKind");
    expect_err(e.remit(freight, 100 * U), "NoteInStatement");
    let other = e.note("DN-2", 500 * U);
    e.open(DEC).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.propose(&d, DEC, 1, &[(freight, 500 * U), (other, 500 * U)], DEC31).unwrap();
    expect_err(e.sign(&a, DEC, 1), "NoteAlreadyUsed");
}

#[test]
fn t15_remit_more_than_recorded_collection_rejected() {
    let mut e = Env::new();
    let a = e.c_a.insecure_clone();
    e.note_as(&a, "COD-1", NoteKind::Collected, 30_000 * U, h("cod")).unwrap();
    let cod = e.note_pda("COD-1");
    e.record_collection(cod, 1_000 * U).unwrap();
    e.deposit(5_000 * U).unwrap();
    expect_err(e.remit(cod, 1_001 * U), "ExceedsCollected");
    e.remit(cod, 1_000 * U).unwrap();
    expect_err(e.remit(cod, 1), "ExceedsCollected");
}

#[test]
fn t16_unidentified_deposit_not_payable() {
    let mut e = Env::new();
    let n = e.note("DN-1", 500 * U);
    e.open(NOV).unwrap();
    e.statement(NOV, 1, &[(n, 500 * U)], DEC1);
    let debtor = e.debtor.insecure_clone();
    let src = e.debtor_usdc;
    e.direct_transfer(&debtor, src, 500 * U);
    e.set_time(DEC1);
    e.instruct(NOV, "R-1", 500 * U, &[(n, 500 * U)]);
    expect_err(e.pay(NOV, "R-1"), "InsufficientIdentifiedFunds");
    assert_eq!(e.balance(&e.vault), 500 * U);
}

#[test]
fn t17_other_mint_or_duplicate_account_rejected() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 100 * U, &[(freight, 100 * U)]);
    let fake = e.mint(6);
    let creditor = e.creditor.pubkey();
    let fake_acct = e.token_account_of(&fake, &creditor, 0);
    let p = e.payer.insecure_clone();
    let ix = e.pay_ix(&p.pubkey(), NOV, "R-1", fake_acct, fake);
    expect_err(e.send(&[ix], &[&p]), "MintNotAllowed");
    let ix = e.pay_ix(&p.pubkey(), NOV, "R-1", fake_acct, e.usdc);
    expect_err(e.send(&[ix], &[&p]), "ConstraintTokenMint");
    let vault = e.vault;
    let ix = e.pay_ix(&p.pubkey(), NOV, "R-1", vault, e.usdc);
    expect_err(e.send(&[ix], &[&p]), "ConstraintDuplicateMutableAccount");
    assert_eq!(e.balance(&e.vault), 2_000 * U);
}

#[test]
fn t18_debtor_alone_cannot_finalize_v1_or_new_version() {
    let mut e = Env::new();
    let n = e.note("DN-1", 500 * U);
    e.open(NOV).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.propose(&d, NOV, 1, &[(n, 500 * U)], DEC1).unwrap();
    expect_err(e.sign(&d, NOV, 1), "CounterpartySignatureRequired");
    assert_eq!(e.settlement(NOV).current_version, 0);
    e.sign(&a, NOV, 1).unwrap();
    e.propose(&d, NOV, 2, &[(n, 100 * U)], DEC1).unwrap();
    expect_err(e.sign(&d, NOV, 2), "CounterpartySignatureRequired");
    assert_eq!(e.settlement(NOV).current_version, 1);
}

#[test]
fn t19_statement_with_unregistered_payee_rejected() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    let (_, thief) = e.attacker();
    let d = e.d_signer.insecure_clone();
    expect_err(e.propose_full(&d, NOV, 2, &[(freight, 1_000 * U)], thief, DEC31, PayMethod::UsdcOnly), "PayeeNotRegistered");
}

#[test]
fn t20_debtor_cannot_rotate_creditor_keys() {
    let mut e = Env::new();
    let debtor = e.debtor.insecure_clone();
    let k = Keypair::new();
    expect_err(e.rotate_as(&debtor, Role::CreditorSignerA, k.pubkey()), "NotOwnCompanyRole");
    expect_err(e.rotate_as(&debtor, Role::CreditorSignerB, k.pubkey()), "NotOwnCompanyRole");
    let creditor = e.creditor.insecure_clone();
    expect_err(e.rotate_as(&creditor, Role::Payer, k.pubkey()), "NotOwnCompanyRole");
}

#[test]
fn t21_second_statement_for_same_settlement_key_rejected() {
    let mut e = Env::new();
    e.november();
    expect_err(e.open(NOV), "SettlementExists");
    let n = e.note("DN-X", 100 * U);
    let a = e.c_a.insecure_clone();
    expect_err(e.propose(&a, NOV, 1, &[(n, 100 * U)], DEC31), "BadVersionNumber");
}

#[test]
fn t22_withdraw_touching_locked_funds_rejected() {
    let mut e = Env::new();
    e.november();
    let a = e.c_a.insecure_clone();
    e.note_as(&a, "COD-1", NoteKind::Collected, 900 * U, h("cod")).unwrap();
    let cod = e.note_pda("COD-1");
    e.record_collection(cod, 300 * U).unwrap();
    e.deposit(500 * U).unwrap();
    let refund = e.refund;
    expect_err(e.withdraw(201 * U, refund), "ExceedsWithdrawable");
    let (stranger, src) = e.attacker();
    let d = e.deployer.insecure_clone();
    let ix = spl::instruction::mint_to(&spl::ID, &e.usdc, &src, &d.pubkey(), &[], 50 * U).unwrap();
    e.send(&[ix], &[&d]).unwrap();
    e.direct_transfer(&stranger, src, 50 * U);
    expect_err(e.withdraw(201 * U, refund), "ExceedsWithdrawable");
    let (_, other) = e.attacker();
    expect_err(e.withdraw(100 * U, other), "RefundAccountMismatch");
    e.withdraw(200 * U, refund).unwrap();
}

#[test]
fn t23_upgrade_of_frozen_program_rejected() {
    let mut e = Env::new();
    let elf = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/third_ledger.so"));
    let auth = e.deployer.insecure_clone();
    let upgrade = |e: &mut Env| -> Result<(), String> {
        let buffer = Pubkey::new_unique();
        let mut data = vec![1u8, 0, 0, 0, 1];
        data.extend_from_slice(auth.pubkey().as_ref());
        data.extend_from_slice(elf);
        let mut acct = e.svm.get_account(&e.config).unwrap();
        acct.lamports = e.svm.minimum_balance_for_rent_exemption(data.len());
        acct.data = data;
        acct.owner = loader();
        acct.executable = false;
        e.svm.set_account(buffer, acct).unwrap();
        let ix = Instruction::new_with_bytes(
            loader(),
            &3u32.to_le_bytes(),
            vec![
                AccountMeta::new(programdata(&e.pid), false),
                AccountMeta::new(e.pid, false),
                AccountMeta::new(buffer, false),
                AccountMeta::new(auth.pubkey(), true),
                AccountMeta::new_readonly("SysvarRent111111111111111111111111111111111".parse::<Pubkey>().unwrap(), false),
                AccountMeta::new_readonly("SysvarC1ock11111111111111111111111111111111".parse::<Pubkey>().unwrap(), false),
                AccountMeta::new_readonly(auth.pubkey(), true),
            ],
        );
        e.send(&[ix], &[&auth])
    };
    e.warp(10);
    upgrade(&mut e).expect("control: upgrade with authority set should work");
    let pd = programdata(&e.pid);
    let mut acct = e.svm.get_account(&pd).unwrap();
    acct.data[12] = 0;
    e.svm.set_account(pd, acct).unwrap();
    e.warp(10);
    expect_err(upgrade(&mut e), "Immutable");
}

#[test]
fn t24_allocation_mismatch_or_over_note_limit_rejected() {
    let mut e = Env::new();
    let (freight, handling, _) = e.november();
    let i = e.instructor.insecure_clone();
    expect_err(e.create_as(&i, NOV, "R-1", 500 * U, &[(freight, 300 * U), (handling, 100 * U)]), "AllocationSumMismatch");
    expect_err(e.create_as(&i, NOV, "R-2", 700 * U, &[(handling, 700 * U)]), "ExceedsNoteLimit");
    let d = e.d_signer.insecure_clone();
    e.hold_as(&d, NOV, freight, 700 * U).unwrap();
    expect_err(e.create_as(&i, NOV, "R-3", 400 * U, &[(freight, 400 * U)]), "ExceedsNoteLimit");
}

#[test]
fn t25_same_file_under_new_number_rejected() {
    let mut e = Env::new();
    let a = e.c_a.insecure_clone();
    e.note_as(&a, "DN-1", NoteKind::Service, 100 * U, h("scan")).unwrap();
    expect_err(e.note_as(&a, "DN-1-B", NoteKind::Service, 100 * U, h("scan")), "DuplicateFileHash");
    expect_err(e.note_as(&a, "DN-1", NoteKind::Service, 100 * U, h("rescan")), "DuplicateNote");
}

#[test]
fn t26_unidentified_refund_to_other_address_rejected() {
    let mut e = Env::new();
    let (stranger, src) = e.attacker();
    let d = e.deployer.insecure_clone();
    let ix = spl::instruction::mint_to(&spl::ID, &e.usdc, &src, &d.pubkey(), &[], 250 * U).unwrap();
    e.send(&[ix], &[&d]).unwrap();
    e.direct_transfer(&stranger, src, 250 * U);
    let rec = e.record_unidentified(src, 250 * U).unwrap();
    let (_, thief) = e.attacker();
    expect_err(e.return_unidentified(rec, thief), "UnidentifiedSourceMismatch");
    expect_err(e.record_unidentified(src, 1).map(|_| ()), "ExceedsUnidentified");
}

#[test]
fn t27_extending_pause_without_other_signer_rejected() {
    let mut e = Env::new();
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    e.warp(PAUSE_SPAN - 60);
    expect_err(e.extend_as(&custodian), "PauseExtensionNeedsOtherSigner");
    let p = e.payer.insecure_clone();
    expect_err(e.extend_as(&p), "Unauthorized");
    e.warp(61);
    assert!(!e.pair_state().is_paused(e.now()));
    expect_err(e.pause_as(&custodian), "PauseExtensionNeedsOtherSigner");
    let a = e.c_a.insecure_clone();
    e.pause_as(&a).unwrap();
    assert!(e.pair_state().is_paused(e.now()));
}

#[test]
fn x01_statement_swapped_before_countersign_rejected() {
    let mut e = Env::new();
    let n = e.note("DN-1", 1_000 * U);
    e.open(NOV).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.propose(&a, NOV, 1, &[(n, 500 * U)], DEC31).unwrap();
    let reviewed = e.terms(NOV, 1);
    e.propose(&a, NOV, 1, &[(n, 1_000 * U)], 0).unwrap();
    expect_err(e.sign_with(&d, NOV, 1, reviewed), "TermsChanged");
    assert_eq!(e.settlement(NOV).current_version, 0);
    let n2 = e.note("DN-2", 1_000 * U);
    let reviewed = e.terms(NOV, 1);
    e.propose(&a, NOV, 1, &[(n2, 1_000 * U)], 0).unwrap();
    expect_err(e.sign_with(&d, NOV, 1, reviewed), "TermsChanged");
    e.sign(&d, NOV, 1).unwrap();
    assert_eq!(e.version(NOV, 1).revision, 2);
}

#[test]
fn x02_repause_keeps_suspect_window_from_first_pause() {
    let mut e = Env::new();
    let n = e.note("DN-1201", 900 * U);
    e.open(DEC).unwrap();
    e.deposit(900 * U).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.set_time(DEC31 - 6 * 86_400);
    e.propose(&d, DEC, 1, &[(n, 900 * U)], DEC31).unwrap();
    e.sign(&a, DEC, 1).unwrap();
    e.set_time(DEC31);
    e.instruct(DEC, "R-1", 900 * U, &[(n, 900 * U)]);
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    e.warp(PAUSE_SPAN + 3_600);
    e.pause_as(&a).unwrap();
    let (debtor, new_signer) = (e.debtor.insecure_clone(), Keypair::new());
    e.svm.airdrop(&new_signer.pubkey(), 1_000_000_000).unwrap();
    e.rotate_as(&debtor, Role::DebtorSigner, new_signer.pubkey()).unwrap();
    e.warp(ROTATION_WAIT);
    e.confirm_rotation_as(&debtor, true).unwrap();
    e.resume_as(&new_signer, &a, ResumeScope::DebtorStatementKey).unwrap();
    expect_err(e.pay(DEC, "R-1"), "SuspectStatementNeedsResign");
}

#[test]
fn x03_remittance_and_statement_funds_do_not_mix() {
    let mut e = Env::new();
    let (freight, handling, docs) = e.november();
    let a = e.c_a.insecure_clone();
    e.note_as(&a, "COD-1", NoteKind::Collected, 900 * U, h("cod")).unwrap();
    let cod = e.note_pda("COD-1");
    e.record_collection(cod, 300 * U).unwrap();
    expect_err(e.remit(cod, 300 * U), "InsufficientIdentifiedFunds");
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 1_000 * U, &[(freight, 1_000 * U)]);
    e.instruct(NOV, "R-2", 1_000 * U, &[(handling, 600 * U), (docs, 400 * U)]);
    e.pay(NOV, "R-1").unwrap();
    expect_err(e.pay(NOV, "R-2"), "InsufficientIdentifiedFunds");
    e.deposit(300 * U).unwrap();
    e.pay(NOV, "R-2").unwrap();
    e.remit(cod, 300 * U).unwrap();
    assert_eq!(e.balance(&e.vault), 0);
}

#[test]
fn x04_refund_account_must_be_debtor_owned() {
    let mut e = Env::new();
    let debtor = e.debtor.insecure_clone();
    let other_creditor = Pubkey::new_unique();
    let pair = pda(&[PAIR_SEED, debtor.pubkey().as_ref(), other_creditor.as_ref(), e.usdc.as_ref()], &e.pid);
    let vault = pda(&[VAULT_SEED, pair.as_ref()], &e.pid);
    let ix = e.ix(
        third_ledger::instruction::CreatePair { roles: e.roles(), custodian: e.custodian.pubkey() },
        third_ledger::accounts::CreatePair {
            debtor: debtor.pubkey(),
            creditor: other_creditor,
            config: e.config,
            mint: e.usdc,
            pair,
            vault,
            debtor_refund: e.a1,
            token_program: spl::ID,
            system_program: system_program::ID,
        },
    );
    expect_err(e.send(&[ix], &[&debtor]), "ConstraintTokenOwner");
}

#[test]
fn x05_leaked_creditor_key_cannot_resign_its_own_statement() {
    let mut e = Env::new();
    let n = e.note("DN-1201", 900 * U);
    e.open(DEC).unwrap();
    e.deposit(900 * U).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.set_time(DEC31 - 2 * 86_400);
    e.propose(&a, DEC, 1, &[(n, 900 * U)], DEC31).unwrap();
    e.sign(&d, DEC, 1).unwrap();
    e.set_time(DEC31);
    e.instruct(DEC, "R-1", 900 * U, &[(n, 900 * U)]);
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    let creditor = e.creditor.insecure_clone();
    let (new_b, new_a) = (Keypair::new(), Keypair::new());
    e.svm.airdrop(&new_b.pubkey(), 1_000_000_000).unwrap();
    e.svm.airdrop(&new_a.pubkey(), 1_000_000_000).unwrap();
    e.rotate_as(&creditor, Role::CreditorSignerB, new_b.pubkey()).unwrap();
    e.warp(ROTATION_WAIT);
    e.confirm_rotation_as(&creditor, false).unwrap();
    expect_err(e.resume_as(&d, &new_b, ResumeScope::CreditorSignerAKey), "LeakedKeyNotRotated");
    e.rotate_as(&creditor, Role::CreditorSignerA, new_a.pubkey()).unwrap();
    e.warp(ROTATION_WAIT);
    e.confirm_rotation_as(&creditor, false).unwrap();
    e.resume_as(&d, &new_b, ResumeScope::CreditorSignerAKey).unwrap();
    expect_err(e.pay(DEC, "R-1"), "SuspectStatementNeedsResign");
    expect_err(e.resign_as(&a, DEC, 1), "Unauthorized");
    e.resign_as(&new_a, DEC, 1).unwrap();
    e.pay(DEC, "R-1").unwrap();
}

#[test]
fn x06_no_statement_signing_until_both_companies_resume() {
    let mut e = Env::new();
    let n = e.note("DN-1201", 900 * U);
    e.open(DEC).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.propose(&a, DEC, 1, &[(n, 900 * U)], DEC31).unwrap();
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    expect_err(e.sign(&d, DEC, 1), "StatementsFrozenUntilResume");
    expect_err(e.propose(&d, DEC, 1, &[(n, 800 * U)], DEC31), "StatementsFrozenUntilResume");
    e.warp(PAUSE_SPAN + 1);
    expect_err(e.sign(&d, DEC, 1), "StatementsFrozenUntilResume");
    e.resume_full(&d, &a, Some(&custodian), ResumeScope::NoKeyLeaked).unwrap();
    e.sign(&d, DEC, 1).unwrap();
}

#[test]
fn x07_lapsed_pause_without_resume_keeps_recent_statements_suspect() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    let n = e.note("DN-1201", 900 * U);
    e.open(DEC).unwrap();
    e.deposit(900 * U).unwrap();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    e.set_time(DEC31 - 2 * 86_400);
    e.propose(&a, DEC, 1, &[(n, 900 * U)], DEC31).unwrap();
    e.sign(&d, DEC, 1).unwrap();
    e.set_time(DEC31);
    e.instruct(DEC, "R-1", 900 * U, &[(n, 900 * U)]);
    e.instruct(NOV, "R-1", 100 * U, &[(freight, 100 * U)]);
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    e.warp(PAUSE_SPAN + 1);
    expect_err(e.pay(DEC, "R-1"), "SuspectStatementNeedsResign");
    e.pay(NOV, "R-1").unwrap();
}

#[test]
fn x08_collection_record_needs_two_debtor_keys() {
    let mut e = Env::new();
    let a = e.c_a.insecure_clone();
    e.note_as(&a, "COD-1", NoteKind::Collected, 900 * U, h("cod")).unwrap();
    let cod = e.note_pda("COD-1");
    let d = e.d_signer.insecure_clone();
    expect_err(e.record_collection_as(&d, &d, cod, 900 * U), "Unauthorized");
    e.deposit(900 * U).unwrap();
    expect_err(e.remit(cod, 900 * U), "ExceedsCollected");
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    expect_err(e.record_collection(cod, 100 * U), "Paused");
}

#[test]
fn x09_payer_scope_resume_requires_rotation() {
    let mut e = Env::new();
    let (freight, _, _) = e.november();
    e.set_time(DEC31);
    e.instruct(NOV, "R-1", 100 * U, &[(freight, 100 * U)]);
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&custodian).unwrap();
    expect_err(e.resume_as(&d, &a, ResumeScope::PayerKey), "LeakedKeyNotRotated");
    let (debtor, new_payer) = (e.debtor.insecure_clone(), Keypair::new());
    e.svm.airdrop(&new_payer.pubkey(), 1_000_000_000).unwrap();
    e.rotate_as(&debtor, Role::Payer, new_payer.pubkey()).unwrap();
    e.warp(ROTATION_WAIT);
    e.confirm_rotation_as(&debtor, true).unwrap();
    e.resume_as(&d, &a, ResumeScope::PayerKey).unwrap();
    expect_err(e.pay(NOV, "R-1"), "Unauthorized");
    let a1 = e.a1;
    e.pay_to_as(&new_payer, NOV, "R-1", a1).unwrap();
}

#[test]
fn x10_no_key_leaked_resume_needs_custodian() {
    let mut e = Env::new();
    let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
    let custodian = e.custodian.insecure_clone();
    e.pause_as(&a).unwrap();
    expect_err(e.resume_as(&d, &a, ResumeScope::NoKeyLeaked), "CustodianSignatureRequired");
    let (stranger, _) = e.attacker();
    expect_err(e.resume_full(&d, &a, Some(&stranger), ResumeScope::NoKeyLeaked), "CustodianSignatureRequired");
    e.resume_full(&d, &a, Some(&custodian), ResumeScope::NoKeyLeaked).unwrap();
    assert_eq!(e.pair_state().paused_at, 0);
}
