pub(super) use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{
            instruction::{AccountMeta, Instruction},
            system_program,
        },
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::{
        associated_token::{get_associated_token_address as ata, spl_associated_token_account::instruction::create_associated_token_account as create_ata},
        compat::spl_token_interface as spl,
        token::TokenAccount,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    third_ledger::{constants::*, state::*},
};

pub(super) const U: u64 = 1_000_000;
pub(super) const DEC1: i64 = 1_796_083_200;
pub(super) const DEC31: i64 = 1_798_675_200;
pub(super) const NOV: u32 = 202611;
pub(super) const DEC: u32 = 202612;

pub(super) fn pda(seeds: &[&[u8]], pid: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(seeds, pid).0
}

pub(super) fn loader() -> Pubkey {
    anchor_lang::solana_program::bpf_loader_upgradeable::ID
}

pub(super) fn programdata(pid: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[pid.as_ref()], &loader()).0
}

pub(super) fn expect_err(r: Result<(), String>, needle: &str) {
    let e = r.expect_err("expected rejection");
    assert!(e.contains(needle), "expected `{needle}` in:\n{e}");
}

pub(super) fn h(tag: &str) -> [u8; 32] {
    let mut out = [0u8; 32];
    for (i, b) in tag.bytes().enumerate() {
        out[i % 32] ^= b.wrapping_add(i as u8);
    }
    out[31] ^= tag.len() as u8;
    out
}

pub(super) struct Env {
    pub(super) svm: LiteSVM,
    pub(super) pid: Pubkey,
    pub(super) deployer: Keypair,
    pub(super) usdc: Pubkey,
    pub(super) config: Pubkey,
    pub(super) debtor: Keypair,
    pub(super) creditor: Keypair,
    pub(super) custodian: Keypair,
    pub(super) d_signer: Keypair,
    pub(super) instructor: Keypair,
    pub(super) approver: Keypair,
    pub(super) payer: Keypair,
    pub(super) c_a: Keypair,
    pub(super) c_b: Keypair,
    pub(super) pair: Pubkey,
    pub(super) vault: Pubkey,
    pub(super) a1: Pubkey,
    pub(super) refund: Pubkey,
    pub(super) debtor_usdc: Pubkey,
}

impl Env {
    pub(super) fn send(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> Result<(), String> {
        let bh = self.svm.latest_blockhash();
        let msg = Message::new_with_blockhash(ixs, Some(&signers[0].pubkey()), &bh);
        let tx = match VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers) {
            Ok(tx) => tx,
            Err(err) => return Err(format!("MissingSignature {err:?}")),
        };
        let r = self.svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?} {}", e.err, e.meta.logs.join("\n")));
        self.svm.expire_blockhash();
        r
    }

    pub(super) fn funded(svm: &mut LiteSVM) -> Keypair {
        let k = Keypair::new();
        svm.airdrop(&k.pubkey(), 100_000_000_000).unwrap();
        k
    }

    pub(super) fn ix<D: InstructionData, A: ToAccountMetas>(&self, data: D, accounts: A) -> Instruction {
        Instruction::new_with_bytes(self.pid, &data.data(), accounts.to_account_metas(None))
    }

    pub(super) fn new() -> Self {
        let pid = third_ledger::id();
        let mut svm = LiteSVM::new();
        svm.add_program(pid, include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/third_ledger.so"))).unwrap();
        let deployer = Self::funded(&mut svm);
        let pd = programdata(&pid);
        let mut acct = svm.get_account(&pd).unwrap();
        acct.data[12] = 1;
        acct.data[13..45].copy_from_slice(deployer.pubkey().as_ref());
        svm.set_account(pd, acct).unwrap();
        let mut c = svm.get_sysvar::<Clock>();
        c.unix_timestamp = DEC1 - 86_400;
        svm.set_sysvar(&c);
        let ks: Vec<Keypair> = (0..9).map(|_| Self::funded(&mut svm)).collect();
        let mut it = ks.into_iter();
        let mut e = Env {
            svm,
            pid,
            deployer,
            usdc: Pubkey::default(),
            config: pda(&[CONFIG_SEED], &pid),
            debtor: it.next().unwrap(),
            creditor: it.next().unwrap(),
            custodian: it.next().unwrap(),
            d_signer: it.next().unwrap(),
            instructor: it.next().unwrap(),
            approver: it.next().unwrap(),
            payer: it.next().unwrap(),
            c_a: it.next().unwrap(),
            c_b: it.next().unwrap(),
            pair: Pubkey::default(),
            vault: Pubkey::default(),
            a1: Pubkey::default(),
            refund: Pubkey::default(),
            debtor_usdc: Pubkey::default(),
        };
        e.usdc = e.mint(6);
        let d = e.deployer.insecure_clone();
        let ix = e.ix(
            third_ledger::instruction::Initialize {},
            third_ledger::accounts::Initialize {
                authority: d.pubkey(),
                program: pid,
                program_data: programdata(&pid),
                config: e.config,
                usdc_mint: e.usdc,
                system_program: system_program::ID,
            },
        );
        e.send(&[ix], &[&d]).unwrap();
        e.pair = pda(&[PAIR_SEED, e.debtor.pubkey().as_ref(), e.creditor.pubkey().as_ref(), e.usdc.as_ref()], &pid);
        e.vault = pda(&[VAULT_SEED, e.pair.as_ref()], &pid);
        let (debtor, creditor) = (e.debtor.pubkey(), e.creditor.pubkey());
        e.debtor_usdc = e.token_account(&debtor, 10_000 * U);
        e.refund = e.debtor_usdc;
        e.a1 = e.token_account(&creditor, 0);
        e.create_pair().unwrap();
        let a1 = e.a1;
        e.accept_pair(&[a1]).unwrap();
        e
    }

    pub(super) fn mint(&mut self, decimals: u8) -> Pubkey {
        let m = Keypair::new();
        let rent = self.svm.minimum_balance_for_rent_exemption(82usize);
        let d = self.deployer.insecure_clone();
        let ixs = [
            anchor_lang::solana_program::system_instruction::create_account(&d.pubkey(), &m.pubkey(), rent, 82u64, &spl::ID),
            spl::instruction::initialize_mint2(&spl::ID, &m.pubkey(), &d.pubkey(), None, decimals).unwrap(),
        ];
        self.send(&ixs, &[&d, &m]).unwrap();
        m.pubkey()
    }

    pub(super) fn token_account_of(&mut self, mint: &Pubkey, owner: &Pubkey, amount: u64) -> Pubkey {
        let d = self.deployer.insecure_clone();
        let a = ata(owner, mint);
        if self.svm.get_account(&a).is_none() {
            self.send(&[create_ata(&d.pubkey(), owner, mint, &spl::ID)], &[&d]).unwrap();
        }
        if amount > 0 {
            let ix = spl::instruction::mint_to(&spl::ID, mint, &a, &d.pubkey(), &[], amount).unwrap();
            self.send(&[ix], &[&d]).unwrap();
        }
        a
    }

    pub(super) fn token_account(&mut self, owner: &Pubkey, amount: u64) -> Pubkey {
        let m = self.usdc;
        self.token_account_of(&m, owner, amount)
    }

    pub(super) fn balance(&self, a: &Pubkey) -> u64 {
        TokenAccount::try_deserialize(&mut self.svm.get_account(a).unwrap().data.as_slice()).unwrap().amount
    }

    pub(super) fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub(super) fn set_time(&mut self, t: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp = t;
        c.slot += 1;
        self.svm.set_sysvar(&c);
        self.svm.expire_blockhash();
    }

    pub(super) fn warp(&mut self, secs: i64) {
        let t = self.now() + secs;
        self.set_time(t);
    }

    pub(super) fn load<T: AccountDeserialize>(&self, k: &Pubkey) -> T {
        T::try_deserialize(&mut self.svm.get_account(k).unwrap().data.as_slice()).unwrap()
    }

    pub(super) fn pair_state(&self) -> Pair {
        self.load(&self.pair)
    }

    pub(super) fn settlement_pda(&self, period: u32) -> Pubkey {
        pda(&[SETTLEMENT_SEED, self.pair.as_ref(), &period.to_le_bytes()], &self.pid)
    }

    pub(super) fn version_pda(&self, period: u32, n: u16) -> Pubkey {
        pda(&[VERSION_SEED, self.settlement_pda(period).as_ref(), &n.to_le_bytes()], &self.pid)
    }

    pub(super) fn note_pda(&self, no: &str) -> Pubkey {
        pda(&[NOTE_SEED, self.pair.as_ref(), no.as_bytes()], &self.pid)
    }

    pub(super) fn instr_pda(&self, period: u32, req: &str) -> Pubkey {
        pda(&[INSTRUCTION_SEED, self.settlement_pda(period).as_ref(), req.as_bytes()], &self.pid)
    }

    pub(super) fn settlement(&self, period: u32) -> Settlement {
        self.load(&self.settlement_pda(period))
    }

    pub(super) fn version(&self, period: u32, n: u16) -> Version {
        self.load(&self.version_pda(period, n))
    }

    pub(super) fn payable(&self, period: u32) -> u64 {
        let s = self.settlement(period);
        if s.current_version == 0 {
            return 0;
        }
        let v = self.version(period, s.current_version);
        if self.now() < v.payable_at {
            return 0;
        }
        v.approved_total.saturating_sub(s.paid_total).saturating_sub(v.held_total)
    }

    pub(super) fn roles(&self) -> DebtorRoles {
        DebtorRoles { signer: self.d_signer.pubkey(), instructor: self.instructor.pubkey(), approver: self.approver.pubkey(), payer: self.payer.pubkey() }
    }

    pub(super) fn create_pair(&mut self) -> Result<(), String> {
        let debtor = self.debtor.insecure_clone();
        let ix = self.ix(
            third_ledger::instruction::CreatePair { roles: self.roles(), custodian: self.custodian.pubkey() },
            third_ledger::accounts::CreatePair {
                debtor: debtor.pubkey(),
                creditor: self.creditor.pubkey(),
                config: self.config,
                mint: self.usdc,
                pair: self.pair,
                vault: self.vault,
                debtor_refund: self.refund,
                token_program: spl::ID,
                system_program: system_program::ID,
            },
        );
        self.send(&[ix], &[&debtor])
    }

    pub(super) fn accept_pair(&mut self, payees: &[Pubkey]) -> Result<(), String> {
        let creditor = self.creditor.insecure_clone();
        let ix = self.ix(
            third_ledger::instruction::AcceptPair {
                roles: CreditorRoles { signer_a: self.c_a.pubkey(), signer_b: self.c_b.pubkey() },
                payees: payees.to_vec(),
            },
            third_ledger::accounts::AcceptPair { creditor: creditor.pubkey(), pair: self.pair },
        );
        self.send(&[ix], &[&creditor])
    }

    pub(super) fn deposit(&mut self, amount: u64) -> Result<(), String> {
        let debtor = self.debtor.insecure_clone();
        let ix = self.ix(
            third_ledger::instruction::Deposit { amount },
            third_ledger::accounts::Deposit { debtor: debtor.pubkey(), pair: self.pair, mint: self.usdc, from: self.debtor_usdc, vault: self.vault, token_program: spl::ID },
        );
        self.send(&[ix], &[&debtor])
    }

    pub(super) fn note_as(&mut self, who: &Keypair, no: &str, kind: NoteKind, amount: u64, file: [u8; 32]) -> Result<(), String> {
        let ix = self.ix(
            third_ledger::instruction::RegisterNote { number: no.to_string(), kind, amount, file_hash: file },
            third_ledger::accounts::RegisterNote {
                signer: who.pubkey(),
                pair: self.pair,
                note: self.note_pda(no),
                file_hash_record: pda(&[HASH_SEED, self.pair.as_ref(), file.as_ref()], &self.pid),
                system_program: system_program::ID,
            },
        );
        self.send(&[ix], &[who])
    }

    pub(super) fn note(&mut self, no: &str, amount: u64) -> Pubkey {
        let a = self.c_a.insecure_clone();
        self.note_as(&a, no, NoteKind::Service, amount, h(no)).unwrap();
        self.note_pda(no)
    }

    pub(super) fn open(&mut self, period: u32) -> Result<(), String> {
        let s = self.d_signer.insecure_clone();
        let ix = self.ix(
            third_ledger::instruction::OpenSettlement { period },
            third_ledger::accounts::OpenSettlement { signer: s.pubkey(), pair: self.pair, settlement: self.settlement_pda(period), system_program: system_program::ID },
        );
        self.send(&[ix], &[&s])
    }

    pub(super) fn propose_full(&mut self, who: &Keypair, period: u32, n: u16, lines: &[(Pubkey, u64)], payee: Pubkey, payable_at: i64, method: PayMethod) -> Result<(), String> {
        let ix = self.ix(
            third_ledger::instruction::ProposeStatement {
                number: n,
                lines: lines.iter().map(|(note, a)| Line { note: *note, approved: *a, held: 0 }).collect(),
                payee,
                payable_at,
                method,
                details_hash: h("details"),
            },
            third_ledger::accounts::ProposeStatement {
                signer: who.pubkey(),
                pair: self.pair,
                settlement: self.settlement_pda(period),
                version: self.version_pda(period, n),
                system_program: system_program::ID,
            },
        );
        self.send(&[ix], &[who])
    }

    pub(super) fn propose(&mut self, who: &Keypair, period: u32, n: u16, lines: &[(Pubkey, u64)], payable_at: i64) -> Result<(), String> {
        let a1 = self.a1;
        self.propose_full(who, period, n, lines, a1, payable_at, PayMethod::UsdcOnly)
    }

    pub(super) fn terms(&self, period: u32, n: u16) -> third_ledger::SignedTerms {
        let v = self.version(period, n);
        third_ledger::SignedTerms { revision: v.revision, approved_total: v.approved_total, payee: v.payee, payable_at: v.payable_at, details_hash: v.details_hash }
    }

    pub(super) fn sign(&mut self, who: &Keypair, period: u32, n: u16) -> Result<(), String> {
        let t = self.terms(period, n);
        self.sign_with(who, period, n, t)
    }

    pub(super) fn sign_with(&mut self, who: &Keypair, period: u32, n: u16, terms: third_ledger::SignedTerms) -> Result<(), String> {
        let v = self.version(period, n);
        let mut ix = self.ix(
            third_ledger::instruction::SignStatement { number: n, terms },
            third_ledger::accounts::SignStatement {
                signer: who.pubkey(),
                pair: self.pair,
                settlement: self.settlement_pda(period),
                version: self.version_pda(period, n),
                prev_version: if n > 1 { Some(self.version_pda(period, n - 1)) } else { None },
            },
        );
        for l in &v.lines {
            ix.accounts.push(AccountMeta::new(l.note, false));
        }
        self.send(&[ix], &[who])
    }

    pub(super) fn statement(&mut self, period: u32, n: u16, lines: &[(Pubkey, u64)], payable_at: i64) {
        let (d, a) = (self.d_signer.insecure_clone(), self.c_a.insecure_clone());
        self.propose(&a, period, n, lines, payable_at).unwrap();
        self.sign(&d, period, n).unwrap();
    }

    pub(super) fn hold_as(&mut self, who: &Keypair, period: u32, note: Pubkey, amount: u64) -> Result<(), String> {
        let n = self.settlement(period).current_version;
        let ix = self.ix(
            third_ledger::instruction::Hold { note, amount },
            third_ledger::accounts::Hold { signer: who.pubkey(), pair: self.pair, settlement: self.settlement_pda(period), version: self.version_pda(period, n) },
        );
        self.send(&[ix], &[who])
    }

    pub(super) fn create_as(&mut self, who: &Keypair, period: u32, req: &str, amount: u64, allocs: &[(Pubkey, u64)]) -> Result<(), String> {
        let n = self.settlement(period).current_version.max(1);
        let ix = self.ix(
            third_ledger::instruction::CreateInstruction {
                request_no: req.to_string(),
                amount,
                allocs: allocs.iter().map(|(note, a)| Alloc { note: *note, amount: *a }).collect(),
            },
            third_ledger::accounts::CreateInstruction {
                signer: who.pubkey(),
                pair: self.pair,
                settlement: self.settlement_pda(period),
                version: self.version_pda(period, n),
                instruction: self.instr_pda(period, req),
                system_program: system_program::ID,
            },
        );
        self.send(&[ix], &[who])
    }

    pub(super) fn approve_as(&mut self, who: &Keypair, period: u32, req: &str) -> Result<(), String> {
        let ix = self.ix(
            third_ledger::instruction::ApproveInstruction {},
            third_ledger::accounts::ApproveInstruction { signer: who.pubkey(), pair: self.pair, settlement: self.settlement_pda(period), instruction: self.instr_pda(period, req) },
        );
        self.send(&[ix], &[who])
    }

    pub(super) fn cancel(&mut self, period: u32, req: &str) -> Result<(), String> {
        let who = self.approver.insecure_clone();
        let ix = self.ix(
            third_ledger::instruction::CancelInstruction {},
            third_ledger::accounts::CancelInstruction { signer: who.pubkey(), pair: self.pair, settlement: self.settlement_pda(period), instruction: self.instr_pda(period, req) },
        );
        self.send(&[ix], &[&who])
    }

    pub(super) fn instruct(&mut self, period: u32, req: &str, amount: u64, allocs: &[(Pubkey, u64)]) {
        let (i, a) = (self.instructor.insecure_clone(), self.approver.insecure_clone());
        self.create_as(&i, period, req, amount, allocs).unwrap();
        self.approve_as(&a, period, req).unwrap();
    }

    pub(super) fn pay_ix(&self, who: &Pubkey, period: u32, req: &str, payee: Pubkey, mint: Pubkey) -> Instruction {
        let i: PayInstruction = self.load(&self.instr_pda(period, req));
        self.ix(
            third_ledger::instruction::Pay {},
            third_ledger::accounts::Pay {
                payer: *who,
                pair: self.pair,
                settlement: self.settlement_pda(period),
                version: self.version_pda(period, i.version),
                instruction: self.instr_pda(period, req),
                mint,
                vault: self.vault,
                payee,
                token_program: spl::ID,
            },
        )
    }

    pub(super) fn pay_to_as(&mut self, who: &Keypair, period: u32, req: &str, payee: Pubkey) -> Result<(), String> {
        let ix = self.pay_ix(&who.pubkey(), period, req, payee, self.usdc);
        self.send(&[ix], &[who])
    }

    pub(super) fn pay(&mut self, period: u32, req: &str) -> Result<(), String> {
        let (p, a1) = (self.payer.insecure_clone(), self.a1);
        self.pay_to_as(&p, period, req, a1)
    }

    pub(super) fn propose_payee(&mut self, one: &Keypair, two: &Keypair, account: Pubkey, remove: bool) -> Result<(), String> {
        let ix = self.ix(
            third_ledger::instruction::ProposePayee { account, remove },
            third_ledger::accounts::ProposePayee { signer_one: one.pubkey(), signer_two: two.pubkey(), pair: self.pair },
        );
        if one.pubkey() == two.pubkey() {
            self.send(&[ix], &[one])
        } else {
            self.send(&[ix], &[one, two])
        }
    }

    pub(super) fn confirm_payee(&mut self) -> Result<(), String> {
        let a = self.c_a.insecure_clone();
        let ix = self.ix(third_ledger::instruction::ConfirmPayee {}, third_ledger::accounts::ConfirmPayee { signer: a.pubkey(), pair: self.pair });
        self.send(&[ix], &[&a])
    }

    pub(super) fn cancel_payee_as(&mut self, who: &Keypair) -> Result<(), String> {
        let ix = self.ix(third_ledger::instruction::CancelPayee {}, third_ledger::accounts::CancelPayee { signer: who.pubkey(), pair: self.pair });
        self.send(&[ix], &[who])
    }

    pub(super) fn rotate_as(&mut self, who: &Keypair, role: Role, new_key: Pubkey) -> Result<(), String> {
        let ix = self.ix(third_ledger::instruction::ProposeRotation { role, new_key }, third_ledger::accounts::ProposeRotation { authority: who.pubkey(), pair: self.pair });
        self.send(&[ix], &[who])
    }

    pub(super) fn confirm_rotation_as(&mut self, who: &Keypair, debtor_side: bool) -> Result<(), String> {
        let ix = self.ix(third_ledger::instruction::ConfirmRotation { debtor_side }, third_ledger::accounts::ConfirmRotation { authority: who.pubkey(), pair: self.pair });
        self.send(&[ix], &[who])
    }

    pub(super) fn cancel_rotation_as(&mut self, who: &Keypair, debtor_side: bool) -> Result<(), String> {
        let ix = self.ix(third_ledger::instruction::CancelRotation { debtor_side }, third_ledger::accounts::CancelRotation { signer: who.pubkey(), pair: self.pair });
        self.send(&[ix], &[who])
    }

    pub(super) fn pause_as(&mut self, who: &Keypair) -> Result<(), String> {
        let ix = self.ix(third_ledger::instruction::Pause {}, third_ledger::accounts::PauseCtx { signer: who.pubkey(), pair: self.pair });
        self.send(&[ix], &[who])
    }

    pub(super) fn extend_as(&mut self, who: &Keypair) -> Result<(), String> {
        let ix = self.ix(third_ledger::instruction::ExtendPause {}, third_ledger::accounts::PauseCtx { signer: who.pubkey(), pair: self.pair });
        self.send(&[ix], &[who])
    }

    pub(super) fn resume_as(&mut self, d: &Keypair, c: &Keypair, scope: ResumeScope) -> Result<(), String> {
        self.resume_full(d, c, None, scope)
    }

    pub(super) fn resume_full(&mut self, d: &Keypair, c: &Keypair, custodian: Option<&Keypair>, scope: ResumeScope) -> Result<(), String> {
        let ix = self.ix(
            third_ledger::instruction::Resume { scope },
            third_ledger::accounts::Resume { debtor_signer: d.pubkey(), creditor_signer: c.pubkey(), custodian: custodian.map(|k| k.pubkey()), pair: self.pair },
        );
        let mut signers: Vec<&Keypair> = vec![d];
        if c.pubkey() != d.pubkey() {
            signers.push(c);
        }
        if let Some(k) = custodian {
            if !signers.iter().any(|s| s.pubkey() == k.pubkey()) {
                signers.push(k);
            }
        }
        self.send(&[ix], &signers)
    }

    pub(super) fn resign_as(&mut self, who: &Keypair, period: u32, n: u16) -> Result<(), String> {
        let ix = self.ix(
            third_ledger::instruction::ResignStatement {},
            third_ledger::accounts::ResignStatement { signer: who.pubkey(), pair: self.pair, settlement: self.settlement_pda(period), version: self.version_pda(period, n) },
        );
        self.send(&[ix], &[who])
    }

    pub(super) fn record_collection(&mut self, note: Pubkey, amount: u64) -> Result<(), String> {
        let (d, ap) = (self.d_signer.insecure_clone(), self.approver.insecure_clone());
        self.record_collection_as(&d, &ap, note, amount)
    }

    pub(super) fn record_collection_as(&mut self, d: &Keypair, ap: &Keypair, note: Pubkey, amount: u64) -> Result<(), String> {
        let ix = self.ix(
            third_ledger::instruction::RecordCollection { amount },
            third_ledger::accounts::RecordCollection { signer: d.pubkey(), approver: ap.pubkey(), pair: self.pair, note },
        );
        if d.pubkey() == ap.pubkey() {
            self.send(&[ix], &[d])
        } else {
            self.send(&[ix], &[d, ap])
        }
    }

    pub(super) fn remit(&mut self, note: Pubkey, amount: u64) -> Result<(), String> {
        let a = self.c_a.insecure_clone();
        let ix = self.ix(
            third_ledger::instruction::RequestRemittance { amount },
            third_ledger::accounts::RequestRemittance { signer: a.pubkey(), pair: self.pair, note, mint: self.usdc, vault: self.vault, payee: self.a1, token_program: spl::ID },
        );
        self.send(&[ix], &[&a])
    }

    pub(super) fn direct_transfer(&mut self, from_owner: &Keypair, from: Pubkey, amount: u64) {
        let ix = spl::instruction::transfer(&spl::ID, &from, &self.vault, &from_owner.pubkey(), &[], amount).unwrap();
        self.send(&[ix], &[from_owner]).unwrap();
    }

    pub(super) fn record_unidentified(&mut self, source: Pubkey, amount: u64) -> Result<Pubkey, String> {
        let d = self.d_signer.insecure_clone();
        let idx = self.pair_state().unidentified_count;
        let record = pda(&[UNIDENTIFIED_SEED, self.pair.as_ref(), &idx.to_le_bytes()], &self.pid);
        let ix = self.ix(
            third_ledger::instruction::RecordUnidentified { source, amount, evidence: h("tx") },
            third_ledger::accounts::RecordUnidentified { signer: d.pubkey(), pair: self.pair, vault: self.vault, record, system_program: system_program::ID },
        );
        self.send(&[ix], &[&d]).map(|_| record)
    }

    pub(super) fn return_unidentified(&mut self, record: Pubkey, destination: Pubkey) -> Result<(), String> {
        let (d, a) = (self.d_signer.insecure_clone(), self.c_a.insecure_clone());
        let ix = self.ix(
            third_ledger::instruction::ReturnUnidentified {},
            third_ledger::accounts::ReturnUnidentified {
                debtor_signer: d.pubkey(),
                creditor_signer: a.pubkey(),
                pair: self.pair,
                record,
                mint: self.usdc,
                vault: self.vault,
                destination,
                token_program: spl::ID,
            },
        );
        self.send(&[ix], &[&d, &a])
    }

    pub(super) fn withdraw(&mut self, amount: u64, destination: Pubkey) -> Result<(), String> {
        let (d, ap) = (self.d_signer.insecure_clone(), self.approver.insecure_clone());
        let ix = self.ix(
            third_ledger::instruction::WithdrawExcess { amount },
            third_ledger::accounts::WithdrawExcess { signer: d.pubkey(), approver: ap.pubkey(), pair: self.pair, mint: self.usdc, vault: self.vault, destination, token_program: spl::ID },
        );
        self.send(&[ix], &[&d, &ap])
    }

    pub(super) fn november(&mut self) -> (Pubkey, Pubkey, Pubkey) {
        let freight = self.note("DN-1101", 1_000 * U);
        let handling = self.note("DN-1102", 600 * U);
        let docs = self.note("DN-1103", 400 * U);
        self.open(NOV).unwrap();
        self.statement(NOV, 1, &[(freight, 1_000 * U), (handling, 600 * U), (docs, 400 * U)], DEC31);
        self.deposit(2_000 * U).unwrap();
        (freight, handling, docs)
    }

    pub(super) fn attacker(&mut self) -> (Keypair, Pubkey) {
        let k = Self::funded(&mut self.svm);
        let kp = k.pubkey();
        let acct = self.token_account(&kp, 0);
        (k, acct)
    }
}
