import type { IPlainTransactionObject as MvxTransactions } from '@multiversx/sdk-core';
import { TransactionInstructionCtorFields } from '@solana/web3.js';
import type { TransactionBase, Transaction as ViemTransaction } from 'viem';

export type BaseTransaction = {
  to: `0x${string}`;
  data: `0x${string}`;
  gasLimit: bigint;
  value: bigint;
  account: string;
  txHash: string;
  signatures?: string[];
  recentBlockhash?: string;
  feePayer?: string;
  instructions?: TransactionInstructionCtorFields[];
  fromChainId?: string;
  toChainId?: string;
  bitcoinParams?: {
    psbt: string;
    signInputs: {
      address: string;
      index: number;
      sighashTypes: number[];
    }[];
    broadcast: boolean;
  };
  suiParams?: {
    transactionBytes?: string;
    sender?: string;
    signature?: string;
  };
};

export type ServerTransaction = BaseTransaction &
  Partial<Omit<MvxTransactions, 'gasLimit' | 'value'>>;

export type TransactionType = TransactionBase & {
  account: `0x${string}`;
};

export type Transaction = ViemTransaction;
