#[allow(dead_code)]
mod common;
use common::*;
use std::collections::{BTreeMap, HashMap};

struct Random(u64);
impl Random {
    fn next(&mut self, limit: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % limit as u64) as usize
    }
}

const ACTIONS: &[&str] = &[
    "create",
    "approve",
    "pay",
    "cancel",
    "hold",
    "propose",
    "sign",
    "resign",
    "propose_payee",
    "confirm_payee",
    "cancel_payee",
    "propose_rotation",
    "confirm_rotation",
    "cancel_rotation",
    "pause",
    "extend",
    "resume",
    "deposit",
    "direct",
    "record_unidentified",
    "return_unidentified",
    "record_collection",
    "remit",
    "withdraw",
    "clock",
];

#[derive(Default)]
struct Stats {
    prefix: BTreeMap<&'static str, [usize; 2]>,
    random: BTreeMap<&'static str, [usize; 2]>,
    random_lifecycles: usize,
    interleaved_lifecycles: usize,
    cases_with_random_payment: usize,
}

// Each entry represents one possible next operation, never a batch of steps.
fn payment_choices(
    e: &Env,
    created: &BTreeMap<String, usize>,
    version: u16,
) -> Vec<(&'static str, String)> {
    let fresh = (0..=created.len())
        .map(|n| format!("R{n}"))
        .find(|request| !created.contains_key(request))
        .unwrap();
    let mut choices = vec![("create", fresh)];
    for request in created.keys() {
        let i: PayInstruction = e.load(&e.instr_pda(NOV, request));
        if i.version == version && !i.executed && !i.cancelled {
            choices.push((if i.approved { "pay" } else { "approve" }, request.clone()));
        }
    }
    choices
}

fn run(seed: u64, steps: usize, stats: &mut Stats, trace: &mut Vec<String>) {
    let mut rng = Random(seed);
    let mut e = Env::new();
    let n = e.note("A", 100 * U);
    let m = e.note("B", 100 * U);
    let creditor = e.c_a.insecure_clone();
    e.note_as(&creditor, "C", NoteKind::Collected, 100 * U, h("C"))
        .unwrap();
    let collected = e.note_pda("C");
    e.open(NOV).unwrap();
    e.deposit(300 * U).unwrap();
    e.statement(NOV, 1, &[(n, 40 * U), (m, 40 * U)], e.now());
    let debtor = e.debtor.insecure_clone();
    let custodian = e.custodian.insecure_clone();
    let (outside, outside_account) = e.attacker();
    let alternate = e.token_account(&creditor.pubkey(), 0);
    let mut records = Vec::new();
    let mut unrecorded = 0u64;
    let mut executed = HashMap::new();
    let mut created = BTreeMap::new();
    let mut paid_in_random = false;
    let mut replacement = Env::funded(&mut e.svm);
    let mut retired = Vec::new();
    let role = [
        Role::DebtorSigner,
        Role::Payer,
        Role::CreditorSignerA,
        Role::CreditorSignerB,
    ][seed as usize % 4];
    let mut proposal_exists = false;

    for step in 0..steps {
        // At the start of each run a normal payment is possible. Other prefixes
        // cover multi-step operations whose waiting periods rarely align by chance.
        let guided: &[usize] = match seed % 4 {
            0 => &[0, 1, 2, 14, 15, 11, 24, 12, 16, 7],
            1 => &[0, 1, 2, 18, 19, 20, 21, 22, 23],
            2 => &[0, 1, 2, 8, 24, 9, 8, 10, 11, 13],
            _ => &[0, 1, 2, 5, 6, 4, 14, 16, 17, 0, 3],
        };
        let planned = step < guided.len();
        let s = e.settlement(NOV);
        let weighted_payment = !planned && rng.next(3) == 0;
        let (action, request) = if weighted_payment {
            let mut choices = payment_choices(&e, &created, s.current_version);
            choices.swap_remove(rng.next(choices.len()))
        } else {
            let action = ACTIONS[if planned {
                guided[step]
            } else {
                rng.next(ACTIONS.len())
            }];
            let mut request = if planned && step < 3 {
                "R0".into()
            } else if planned && step >= 9 {
                "R1".into()
            } else {
                format!("R{}", rng.next(8))
            };
            if action == "pay" && !created.contains_key(&request) {
                request = "R0".into();
            }
            (action, request)
        };
        let note = if planned || rng.next(2) == 0 { n } else { m };
        let units = (1 + rng.next(5) as u64) * U;
        let before = e.pair_state();
        let v = e.version(NOV, s.current_version);
        let before_vault = e.balance(&e.vault);
        let dest = if !planned && !weighted_payment && rng.next(4) == 0 {
            alternate
        } else {
            v.payee
        };
        let mut expected_key = match action {
            "create" => e.instructor.insecure_clone(),
            "approve" => e.approver.insecure_clone(),
            "pay" => e.payer.insecure_clone(),
            "pause" => custodian.insecure_clone(),
            "extend" => e.c_a.insecure_clone(),
            "propose" => e.c_a.insecure_clone(),
            "resign" if !role.is_debtor() => replacement.insecure_clone(),
            _ => e.d_signer.insecure_clone(),
        };
        let mut untrusted = false;
        if !planned
            && !weighted_payment
            && matches!(action, "hold" | "create" | "approve")
            && rng.next(4) == 0
        {
            let candidates = [
                &e.debtor,
                &e.creditor,
                &e.custodian,
                &e.d_signer,
                &e.instructor,
                &e.approver,
                &e.payer,
                &e.c_a,
                &e.c_b,
                &outside,
            ];
            let old = !retired.is_empty() && rng.next(3) == 0;
            let candidate = if old {
                &retired[rng.next(retired.len())]
            } else {
                candidates[rng.next(candidates.len())]
            };
            untrusted = old || candidate.pubkey() == outside.pubkey();
            expected_key = candidate.insecure_clone();
        }
        let auth = if role.is_debtor() {
            debtor.insecure_clone()
        } else {
            e.creditor.insecure_clone()
        };
        let pre_pay: Option<PayInstruction> = if created.contains_key(&request) {
            Some(e.load(&e.instr_pda(NOV, &request)))
        } else {
            None
        };
        let balances = [e.a1, alternate, e.refund].map(|a| e.balance(&a));
        trace.push(format!(
            "{step} {action} {request} {units} prefix={planned} payment_choice={weighted_payment} signer={}",
            expected_key.pubkey()
        ));
        let result = match action {
            "create" => e
                .create_as(&expected_key, NOV, &request, units, &[(note, units)])
                .map(|_| {
                    created.insert(request.clone(), step);
                }),
            "approve" => e.approve_as(&expected_key, NOV, &request),
            "pay" => e.pay_to_as(&expected_key, NOV, &request, dest),
            "cancel" => e.cancel(NOV, &request),
            "hold" => e.hold_as(&expected_key, NOV, note, units),
            "propose" => {
                let payee = if !planned && rng.next(3) == 0 {
                    alternate
                } else {
                    e.a1
                };
                let date = if rng.next(2) == 0 {
                    e.now() + 3600
                } else {
                    e.now()
                };
                e.propose_full(
                    &expected_key,
                    NOV,
                    s.current_version + 1,
                    &[(note, units * 4)],
                    payee,
                    date,
                    PayMethod::UsdcOnly,
                )
                .map(|_| proposal_exists = true)
            }
            "sign" if proposal_exists => e
                .sign(&expected_key, NOV, s.current_version + 1)
                .map(|_| proposal_exists = false),
            "sign" => e.sign(&expected_key, NOV, s.current_version),
            "resign" => {
                if planned && !role.is_debtor() {
                    expected_key = e.c_a.insecure_clone();
                }
                e.resign_as(&expected_key, NOV, s.current_version)
            }
            "propose_payee" => {
                let (a, b) = (e.c_a.insecure_clone(), e.c_b.insecure_clone());
                e.propose_payee(&a, &b, alternate, before.payees.contains(&alternate))
            }
            "confirm_payee" => e.confirm_payee(),
            "cancel_payee" => e.cancel_payee_as(&custodian),
            "propose_rotation" => {
                if before.pending_debtor_rotation.is_none()
                    && before.pending_creditor_rotation.is_none()
                {
                    replacement = Env::funded(&mut e.svm);
                }
                e.rotate_as(&auth, role, replacement.pubkey())
            }
            "confirm_rotation" => e.confirm_rotation_as(&auth, role.is_debtor()).map(|_| {
                let key = match role {
                    Role::Payer => &mut e.payer,
                    Role::DebtorSigner => &mut e.d_signer,
                    Role::CreditorSignerA => &mut e.c_a,
                    Role::CreditorSignerB => &mut e.c_b,
                    _ => unreachable!(),
                };
                retired.push(std::mem::replace(key, replacement.insecure_clone()));
            }),
            "cancel_rotation" => e.cancel_rotation_as(&custodian, role.is_debtor()),
            "pause" => e.pause_as(&expected_key),
            "extend" => e.extend_as(&expected_key),
            "resume" => {
                let (d, a) = (e.d_signer.insecure_clone(), e.c_a.insecure_clone());
                let scopes = [
                    ResumeScope::NoKeyLeaked,
                    ResumeScope::DebtorStatementKey,
                    ResumeScope::PayerKey,
                    ResumeScope::CreditorSignerAKey,
                    ResumeScope::CreditorSignerBKey,
                ];
                let scope = if planned && seed % 4 == 0 {
                    ResumeScope::DebtorStatementKey
                } else if planned {
                    ResumeScope::NoKeyLeaked
                } else {
                    scopes[rng.next(scopes.len())]
                };
                e.resume_full(&d, &a, Some(&custodian), scope)
            }
            "deposit" => e.deposit(units),
            "direct" => {
                let ix = spl::instruction::transfer(
                    &spl::ID,
                    &e.debtor_usdc,
                    &e.vault,
                    &debtor.pubkey(),
                    &[],
                    units,
                )
                .unwrap();
                e.send(&[ix], &[&debtor]).map(|_| unrecorded += units)
            }
            "record_unidentified" => {
                let amount = if planned && unrecorded > 0 {
                    unrecorded
                } else {
                    units
                };
                e.record_unidentified(e.debtor_usdc, amount).map(|r| {
                    records.push(r);
                    unrecorded -= amount;
                })
            }
            "return_unidentified" => {
                let record = records.last().copied().unwrap_or(e.note_pda("absent"));
                e.return_unidentified(record, e.debtor_usdc)
            }
            "record_collection" => {
                e.record_collection(collected, if planned { 5 * U } else { units })
            }
            "remit" => e.remit(collected, units),
            "withdraw" => e.withdraw(units, e.refund),
            "clock" => {
                e.warp(if planned {
                    PAYEE_WAIT + 1
                } else {
                    (1 + rng.next(4320) as i64) * 60
                });
                Ok(())
            }
            _ => unreachable!(),
        };
        let counts = if planned {
            &mut stats.prefix
        } else {
            &mut stats.random
        };
        counts.entry(action).or_default()[usize::from(result.is_err())] += 1;
        let after = e.pair_state();
        let vault = e.balance(&e.vault);
        if result.is_ok() && action == "pay" {
            let i = pre_pay.unwrap();
            assert!(
                !before.is_paused(e.now())
                    && e.now() >= v.payable_at
                    && i.version == s.current_version
            );
            assert!(
                i.amount
                    <= v.approved_total
                        .saturating_sub(s.paid_total)
                        .saturating_sub(v.held_total)
            );
            assert!(executed.insert(request.clone(), i.amount).is_none());
            let created_at = created[&request];
            if created_at >= guided.len() {
                stats.random_lifecycles += 1;
                stats.interleaved_lifecycles += usize::from(step - created_at > 2);
                paid_in_random = true;
            }
        }
        if vault < before_vault {
            let recipient = match action {
                "pay" => dest,
                "remit" => e.a1,
                "withdraw" | "return_unidentified" => e.refund,
                _ => panic!("unexpected outflow"),
            };
            assert!(
                before.payees.contains(&recipient)
                    || (action == "withdraw" && recipient == before.debtor_refund)
                    || (action == "return_unidentified"
                        && recipient == e.load::<Unidentified>(records.last().unwrap()).source)
            );
            let idx = [e.a1, alternate, e.refund]
                .iter()
                .position(|a| *a == recipient)
                .unwrap();
            assert_eq!(e.balance(&recipient) - balances[idx], before_vault - vault);
        }
        assert_eq!(e.balance(&outside_account), 0);
        let current = e.settlement(NOV);
        assert_eq!(current.paid_total, executed.values().sum::<u64>());
        for request in created.keys() {
            let stored: PayInstruction = e.load(&e.instr_pda(NOV, request));
            assert_eq!(stored.executed, executed.contains_key(request));
        }
        let active = e.version(NOV, current.current_version);
        assert!(
            active.status == VersionStatus::Active
                && active.debtor_signed_at != 0
                && active.creditor_signed_at != 0
        );
        assert_eq!(
            vault,
            after.identified + after.unidentified_recorded + unrecorded
        );
        let open_records: u64 = records
            .iter()
            .map(|r| e.load::<Unidentified>(r))
            .filter(|r| !r.returned)
            .map(|r| r.amount)
            .sum();
        assert_eq!(open_records, after.unidentified_recorded);
        if action == "withdraw" && result.is_ok() {
            assert!(after.identified >= after.committed + after.collected_outstanding);
        }
        assert!(!(untrusted && result.is_ok()));
    }
    stats.cases_with_random_payment += usize::from(paid_in_random);
}

#[test]
fn randomized_ledger_order() {
    fn setting(key: &str, default: usize) -> usize {
        let count = std::env::var(key)
            .map(|s| s.parse::<usize>().expect("positive integer"))
            .unwrap_or(default);
        assert!(count > 0);
        count
    }
    let cases = setting("FUZZ_CASES", 4);
    let steps = setting("FUZZ_STEPS", 40);
    let mut stats = Stats::default();
    for seed in 1..=cases as u64 {
        let mut trace = Vec::new();
        if std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            run(seed, steps, &mut stats, &mut trace)
        }))
        .is_err()
        {
            panic!("seed={seed}\n{}", trace.join("\n"));
        }
    }
    println!("cases={cases} steps={steps}");
    println!("action prefix_ok prefix_err random_ok random_err");
    for &name in ACTIONS {
        let [prefix_ok, prefix_err] = stats.prefix.get(name).copied().unwrap_or_default();
        let [random_ok, random_err] = stats.random.get(name).copied().unwrap_or_default();
        println!("{name} {prefix_ok} {prefix_err} {random_ok} {random_err}");
    }
    println!(
        "random_lifecycles={} interleaved_lifecycles={} cases_with_random_payment={}",
        stats.random_lifecycles, stats.interleaved_lifecycles, stats.cases_with_random_payment
    );
    if cases >= 4 && steps >= 40 {
        assert!(
            stats.interleaved_lifecycles > 0,
            "no interleaved create/approve/pay completed in the random phase"
        );
    }
}
