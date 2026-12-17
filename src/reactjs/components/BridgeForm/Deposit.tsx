import { faSpinner } from '@fortawesome/free-solid-svg-icons/faSpinner';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { formatAmount } from '@multiversx/sdk-dapp-utils/out/helpers/formatAmount';
import { useAppKitNetwork } from '@reown/appkit/react';
import { waitForTransactionReceipt } from '@wagmi/core';
import { AxiosError } from 'axios';
import debounce from 'lodash/debounce';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { useBridgeTokenSelection } from './hooks/useBridgeTokenSelection';
import {
  buildEvmSendParams,
  resolveSigningChainType
} from './utils/bridgeFormHelpers';
import { MVX_CHAIN_IDS } from '../../../constants';
import {
  assertAllTransactionsSigned,
  getApiURL,
  resolveSubmittedTxHashes,
  safeImageUrl
} from '../../../helpers';
import { ChainType } from '../../../types/chainType';
import { TransactionNotSignedError } from '../../../types/errors';
import { ProviderType } from '../../../types/providerType';
import { ServerTransaction } from '../../../types/transaction';
import { useWeb3App } from '../../context/useWeb3App';
import {
  sameBridgeApiChainId,
  toBridgeApiChainId
} from '../../helpers/resolveBridgeApiChainId';
import { useAccount } from '../../hooks/useAccount';
import { useBridgeApiChainId } from '../../hooks/useBridgeApiChainId';
import {
  BridgeFormikValuesEnum,
  useBridgeFormik
} from '../../hooks/useBridgeFormik';
import { useDisconnectOnChainTypeChange } from '../../hooks/useDisconnectOnChainTypeChange';
import { useFetchBridgeData } from '../../hooks/useFetchBridgeData';
import { useGetChainId } from '../../hooks/useGetChainId';
import { useNamespaceAddress } from '../../hooks/useNamespaceAddress';
import { useSendTransactions } from '../../hooks/useSendTransactions';
import { useSignTransaction } from '../../hooks/useSignTransaction';
import { useInvalidateHistoryQuery } from '../../queries/useGetHistory.query';
import { useGetRateMutation } from '../../queries/useGetRate.mutation';
import { mxClsx } from '../../utils/mxClsx';
import { AmountCard } from '../AmountCard';
import { AmountInput } from '../AmountInput';
import { MxButton } from '../base';
import { BridgeHistory } from '../BridgeHistory';
import {
  BridgeAccountDisplay,
  BridgeConnectButton,
  MvxAccountDisplay,
  MvxConnectButton
} from '../Connect';
import { ToggleDirection } from '../ToggleDirection/ToggleDirection';
import { TokenSelector } from '../TokenSelector';

interface BridgeFormProps {
  mvxChainId: string;
  mvxAddress?: string;
  username?: string;
  callbackRoute?: string;
  firstTokenIdentifier?: string;
  secondTokenIdentifier?: string;
  firstTokenAmount?: string;
  secondTokenAmount?: string;
  refetchTrigger?: number;
  showHistory?: boolean;
  forcedDestinationTokenSymbol?: string;
  direction: 'deposit' | 'withdraw';
  onSuccessfullySentTransaction?: (txHashes?: string[]) => void;
  onFailedSentTransaction?: (message?: string) => void;
  onHistoryClose?: () => void;
  onMvxConnect: () => void;
  onMvxDisconnect?: () => void;
  onNavigate?: (url: string, options?: object) => void;
  onChangeDirection: () => void;
}

let fetchRateInterval: ReturnType<typeof setInterval>;

export const Deposit = ({
  mvxChainId,
  mvxAddress,
  username,
  callbackRoute = '/',
  firstTokenIdentifier,
  secondTokenIdentifier,
  firstTokenAmount,
  secondTokenAmount,
  refetchTrigger,
  showHistory,
  forcedDestinationTokenSymbol,
  onSuccessfullySentTransaction,
  onFailedSentTransaction,
  onHistoryClose,
  onMvxConnect,
  onMvxDisconnect,
  onNavigate,
  onChangeDirection
}: BridgeFormProps) => {
  const ref = useRef(null);
  const prevSelectedChainIdRef = useRef<string | undefined>(undefined);
  const [isTokenSelectorVisible, setIsTokenSelectorVisible] = useState(false);
  const [pendingSigning, setPendingSigning] = useState(false);
  const [forceRefetchRate, setForceRefetchRate] = useState(1);
  const [siginingTransactionsCount, setSigningTransactionsCount] =
    useState<number>(0);
  const account = useAccount();
  const { switchNetwork } = useAppKitNetwork();
  const invalidateHistoryQuery = useInvalidateHistoryQuery();
  const {
    config,
    options,
    supportedChains: sdkChains,
    nativeAuthToken,
    bridgeOnly
  } = useWeb3App();
  const chainId = useGetChainId();
  const bridgeApiChainId = useBridgeApiChainId();

  const {
    evmTokensWithBalances,
    mvxTokensWithBalances,
    isTokensLoading: tokensLoading,
    isLoadingEvmTokensBalances,
    isLoadingMvxTokensBalances,
    chains = [],
    isChainsLoading
  } = useFetchBridgeData({
    refetchTrigger,
    mvxAddress,
    mvxApiURL: options.mvxApiURL
  });

  const isTokensLoading =
    tokensLoading ||
    isLoadingEvmTokensBalances ||
    isLoadingMvxTokensBalances ||
    isChainsLoading;

  const activeChain = useMemo(() => {
    return sdkChains.find((chain) => sameBridgeApiChainId(chain.id, chainId));
  }, [chainId, sdkChains]);

  const mvxChain = useMemo(() => {
    return chains.find(
      (chain) => chain.chainId.toString() === mvxChainId.toString()
    );
  }, [chainId, chains]);

  const { evm, solana, bitcoin, sui } = useSignTransaction();
  const sendTransactions = useSendTransactions();

  const {
    mutate: getRate,
    data: rate,
    isPending: isPendingRate,
    error: rateError
  } = useGetRateMutation();

  const rateValidationError =
    (rateError as AxiosError)?.response?.status === 400
      ? (rateError as AxiosError<{ message: string }>)?.response?.data.message
      : undefined;

  const handleSwitchNetwork = useCallback(
    (chain: { id: string | number }) => {
      const sdkChain = sdkChains.find((c) =>
        sameBridgeApiChainId(c.id, chain.id)
      );
      if (sdkChain) {
        switchNetwork(sdkChain);
      }
    },
    [sdkChains, switchNetwork]
  );

  const {
    firstToken,
    secondToken,
    fromOptions,
    toOptions,
    selectedChainOption,
    onChangeFirstSelect,
    onChangeSecondSelect,
    handleChangeDirection: handleTokenChangeDirection
  } = useBridgeTokenSelection({
    chains,
    activeChain,
    sdkChains,
    switchNetwork: handleSwitchNetwork,
    fromTokens: evmTokensWithBalances,
    toTokens: mvxTokensWithBalances,
    firstTokenIdentifier,
    secondTokenIdentifier,
    forcedDestinationTokenSymbol,
    isTokensLoading,
    callbackRoute,
    onNavigate
  });

  const isFirstTokenMvx = useMemo(() => {
    return firstToken
      ? MVX_CHAIN_IDS.includes(firstToken.chainId.toString())
      : false;
  }, [firstToken?.chainId]);

  const isSecondTokenMvx = useMemo(() => {
    return secondToken
      ? MVX_CHAIN_IDS.includes(secondToken.chainId.toString())
      : false;
  }, [secondToken?.chainId]);

  const [firstAmount, setFirstAmount] = useState(firstTokenAmount ?? '');
  const [secondAmount, setSecondAmount] = useState(secondTokenAmount ?? '');

  const firstTokenChain = useMemo(() => {
    if (!firstToken) {
      return selectedChainOption;
    }
    return (
      chains.find((chain) =>
        sameBridgeApiChainId(chain.chainId, firstToken.chainId)
      ) ?? selectedChainOption
    );
  }, [firstToken?.chainId, chains, selectedChainOption]);

  const bridgeFromChainId = useMemo(
    () => toBridgeApiChainId(firstToken?.chainId) ?? bridgeApiChainId,
    [firstToken?.chainId, bridgeApiChainId]
  );

  // Disconnect the previous namespace when the "From" chain type changes (e.g. SUI → EVM).
  // Covers token selection, direction toggle, and any other path that changes chainType.
  useDisconnectOnChainTypeChange(firstTokenChain?.chainType);

  // Namespace-scoped sender: ensures the SUI address can't leak into an EVM sender slot
  // (and vice-versa) during cross-namespace switches.
  // Called after firstTokenChain is resolved so the correct chainType is always passed.
  const namespaceSender = useNamespaceAddress(firstTokenChain?.chainType);

  const bridgeAddress = namespaceSender;
  const isAuthenticated = account.isConnected && Boolean(namespaceSender);

  const hasAmounts = firstAmount !== '' && secondAmount !== '';

  const fetchRateDebounced = useCallback(
    debounce(async (amount: string) => {
      if (
        !amount ||
        !Number(amount) ||
        !namespaceSender ||
        !firstToken?.address ||
        !secondToken?.address ||
        !selectedChainOption ||
        !bridgeFromChainId
      ) {
        return;
      }

      getRate({
        nativeAuthToken: nativeAuthToken ?? '',
        body: {
          tokenIn: firstToken.address,
          amountIn: amount,
          fromChainId: bridgeFromChainId,
          tokenOut: secondToken.address,
          toChainId: mvxChainId
        }
      });
    }, 500),
    [
      namespaceSender,
      bridgeFromChainId,
      firstToken?.address,
      secondToken?.address,
      selectedChainOption,
      mvxChainId,
      nativeAuthToken,
      getRate
    ]
  );

  const handleOnChangeFirstAmount = useCallback((amount: string) => {
    setFirstAmount(() => amount);
  }, []);

  const handleOnChangeSecondAmount = useCallback((amount: string) => {
    setSecondAmount(() => amount);
  }, []);

  const handleHistoryClose = useCallback(() => {
    onHistoryClose?.();
  }, [onHistoryClose]);

  const handleOnFirstMaxBtnChange = useCallback(() => {
    const formattedBalance = formatAmount({
      decimals: firstToken?.decimals,
      input: firstToken?.balance ?? '0',
      addCommas: false,
      digits: 4
    });

    formik.setFieldValue('firstAmount', formattedBalance);
    handleOnChangeFirstAmount(formattedBalance);
  }, [firstToken?.balance, firstToken?.decimals, handleOnChangeFirstAmount]);

  const onSuccess = useCallback(
    async (txHashes: string[]) => {
      handleOnChangeFirstAmount('');
      handleOnChangeSecondAmount('');

      // Hack: this is needed to be called twice to invalidate the history query, otherwise the history won't update
      invalidateHistoryQuery();
      invalidateHistoryQuery();
      onSuccessfullySentTransaction?.(txHashes);
    },
    [
      handleOnChangeFirstAmount,
      handleOnChangeSecondAmount,
      onSuccessfullySentTransaction
    ]
  );

  const handleChangeDirection = () => {
    handleTokenChangeDirection();
    onChangeDirection();
  };

  useEffect(() => {
    const prev = prevSelectedChainIdRef.current;
    prevSelectedChainIdRef.current = selectedChainOption?.chainId;

    // Ignore the initial undefined→value transition caused by EVM provider
    // auto-connecting on mount — that is handled by the token-init effect.
    if (!prev) {
      return;
    }

    if (
      firstToken?.chainId &&
      selectedChainOption?.chainId !== firstToken.chainId
    ) {
      const selectedOption = fromOptions?.find(
        (option) => option.chainId.toString() === selectedChainOption?.chainId
      );

      if (!selectedOption) {
        return;
      }

      onChangeFirstSelect(selectedOption);
    }
  }, [selectedChainOption?.chainId, firstToken?.chainId, fromOptions]);

  const onSubmit = useCallback(
    async ({
      transactions,
      provider
    }: {
      transactions: ServerTransaction[];
      provider: ProviderType;
    }) => {
      const signedTransactions: ServerTransaction[] = [];
      setPendingSigning(true);
      setSigningTransactionsCount(() => transactions.length);
      try {
        let txIndex = -1;
        for (const transaction of transactions) {
          ++txIndex;
          try {
            switch (resolveSigningChainType(transaction, firstTokenChain)) {
              case ChainType.evm: {
                const hash = await evm.signTransaction(
                  buildEvmSendParams(transaction, {
                    account: bridgeAddress as `0x${string}`,
                    chainId: firstTokenChain?.chainId
                  })
                );

                if (!hash) {
                  throw new TransactionNotSignedError(
                    'The EVM wallet did not return a transaction hash'
                  );
                }

                signedTransactions.push({
                  ...transaction,
                  txHash: hash
                });

                if (txIndex === transactions.length - 1) {
                  break;
                }

                const transactionReceipt = await waitForTransactionReceipt(
                  config,
                  {
                    confirmations: 1,
                    hash: hash as `0x${string}`
                  }
                );

                console.info({
                  transactionReceipt,
                  hash
                });

                break;
              }
              case ChainType.sol:
                if (!transaction.instructions || !transaction.feePayer) {
                  throw new TransactionNotSignedError(
                    'No Solana instructions or fee payer returned for signing'
                  );
                }

                const txHash = await solana.signTransaction({
                  feePayer: transaction.feePayer,
                  instructions: transaction.instructions,
                  recentBlockhash: transaction.recentBlockhash
                });

                if (!txHash) {
                  throw new TransactionNotSignedError(
                    'The Solana wallet did not return a transaction hash'
                  );
                }

                signedTransactions.push({
                  ...transaction,
                  txHash
                });
                break;

              case ChainType.btc:
                if (!transaction.bitcoinParams) {
                  throw new TransactionNotSignedError(
                    'No Bitcoin params returned for signing'
                  );
                }

                const psbt = await bitcoin.signTransaction(
                  transaction.bitcoinParams
                );

                if (!psbt) {
                  throw new TransactionNotSignedError(
                    'The Bitcoin wallet did not return a signed PSBT'
                  );
                }

                signedTransactions.push({
                  ...transaction,
                  txHash: psbt
                });
                break;

              case ChainType.sui: {
                const serializedTx = transaction.suiParams?.transactionBytes;
                const sender = transaction.suiParams?.sender;

                if (!serializedTx || !sender) {
                  throw new TransactionNotSignedError(
                    'No Sui transaction bytes or sender address returned for signing'
                  );
                }

                const signature = await sui.signTransaction({
                  transaction: serializedTx,
                  address: sender
                });

                if (!signature) {
                  throw new TransactionNotSignedError(
                    'The Sui wallet did not return a signature'
                  );
                }

                signedTransactions.push({
                  ...transaction,
                  suiParams: {
                    ...transaction.suiParams,
                    signature
                  }
                });
                break;
              }
              default:
                throw new TransactionNotSignedError('Provider not supported');
            }

            setSigningTransactionsCount(
              () => transactions.length - 1 - txIndex
            );
          } catch (e) {
            const message =
              e instanceof TransactionNotSignedError
                ? e.message
                : (e as Error)?.name === 'ConnectorChainMismatchError'
                  ? 'Your wallet is on a different network. Switch to the source chain and try again.'
                  : 'Transaction aborted';

            console.error(e);
            toast.dismiss();
            toast.error(message);
            onFailedSentTransaction?.(message);
            setPendingSigning(false);
            setSigningTransactionsCount(0);
            return;
          }
        }

        assertAllTransactionsSigned(transactions, signedTransactions);

        const { data: batch } = await sendTransactions({
          transactions: signedTransactions,
          provider,
          url: getApiURL() ?? '',
          token: nativeAuthToken ?? ''
        });

        onSuccess(resolveSubmittedTxHashes(batch, signedTransactions));
        setPendingSigning(false);
      } catch (e) {
        const message =
          e instanceof TransactionNotSignedError
            ? e.message
            : 'Transaction cancelled';

        console.error(e);
        toast.dismiss();
        toast.error(message);
        onFailedSentTransaction?.(message);
        setPendingSigning(false);
        setSigningTransactionsCount(0);
        resetSwapForm();
        handleOnChangeFirstAmount('');
        handleOnChangeSecondAmount('');
      }
    },
    [
      firstTokenChain,
      bridgeAddress,
      config,
      handleOnChangeFirstAmount,
      handleOnChangeSecondAmount,
      nativeAuthToken,
      onSuccess,
      sendTransactions,
      bitcoin.signTransaction,
      evm.signTransaction,
      solana.signTransaction,
      sui.signTransaction
    ]
  );

  const {
    formik,
    firstAmountError,
    secondAmountError,
    fromChainError,
    senderAddressError,
    receiverAddressError,
    confirmRateError,
    handleBlur,
    handleChange,
    handleSubmit,
    resetSwapForm
  } = useBridgeFormik({
    isMvxConnected: Boolean(mvxAddress),
    rate,
    sender: namespaceSender ?? '',
    receiver: mvxAddress ?? '',
    firstToken,
    firstAmount,
    fromChainId: bridgeFromChainId,
    toChainId: mvxChainId,
    secondToken,
    secondAmount,
    setForceRefetchRate,
    senderChainType: firstTokenChain?.chainType,
    receiverChainType: ChainType.mvx,
    onSubmit
  });

  const hasError = Boolean(
    firstAmountError ||
      secondAmountError ||
      fromChainError ||
      rateValidationError ||
      senderAddressError ||
      receiverAddressError ||
      confirmRateError
  );

  const amountErrorFirstInput = useMemo(() => {
    return firstAmount !== ''
      ? rateValidationError ?? firstAmountError
      : undefined;
  }, [firstAmountError, firstAmount, rateValidationError]);

  const amountErrorSecondInput = useMemo(() => {
    return secondAmount !== ''
      ? fromChainError ?? secondAmountError
      : undefined;
  }, [fromChainError, secondAmountError, secondAmount]);

  useEffect(() => {
    if (!firstAmount) {
      setSecondAmount('');
    }

    fetchRateDebounced(firstAmount);

    if (fetchRateInterval) {
      clearInterval(fetchRateInterval);
    }

    fetchRateInterval = setInterval(() => {
      fetchRateDebounced(firstAmount);
    }, 50 * 1000); // 50sec

    return () => clearInterval(fetchRateInterval);
  }, [firstAmount, forceRefetchRate, fetchRateDebounced]);

  useEffect(() => {
    if (!rate?.amountOut) {
      return;
    }

    formik.setFieldValue(BridgeFormikValuesEnum.secondAmount, rate.amountOut);
    setSecondAmount(rate.amountOut);
  }, [rate?.amountOut]);

  useEffect(() => {
    if (rateValidationError) {
      formik.setFieldValue(BridgeFormikValuesEnum.secondAmount, '0');
      setSecondAmount('0');
    }
  }, [rateValidationError]);

  useEffect(() => {
    if (firstTokenAmount) {
      formik.setFieldValue(
        BridgeFormikValuesEnum.firstAmount,
        firstTokenAmount
      );
      handleOnChangeFirstAmount(firstTokenAmount);
    }
  }, []);

  useEffect(() => {
    if (secondTokenAmount) {
      formik.setFieldValue(
        BridgeFormikValuesEnum.secondAmount,
        secondTokenAmount
      );
      handleOnChangeSecondAmount(secondTokenAmount);
    }
  }, [secondTokenAmount]);

  return (
    <>
      <form
        ref={ref}
        noValidate
        className="liq-flex liq-flex-col liq-gap-1 liq-relative"
        autoComplete="off"
        onSubmit={handleSubmit}
      >
        {showHistory && (
          <BridgeHistory mvxAddress={mvxAddress} onClose={handleHistoryClose} />
        )}
        <AmountCard
          className={mxClsx(
            'liq-pb-8 liq-pt-6 hover:liq-bg-neutral-700/50 sm:liq-pb-6',
            {
              'liq-pointer-events-none': isTokenSelectorVisible,
              'focus-within:liq-outline-neutral-700/75 hover:liq-outline-neutral-700/55 hover:focus-within:liq-outline-neutral-700/80':
                !isTokenSelectorVisible
            }
          )}
        >
          <div className="liq-flex liq-items-center liq-gap-1">
            <span>From</span>
            <BridgeAccountDisplay
              disabled={isPendingRate}
              activeChain={firstTokenChain}
            />
          </div>
          {senderAddressError && (
            <div className="liq-text-red-400 liq-text-xs liq-mt-1">
              {senderAddressError}
            </div>
          )}
          <div className="liq-flex liq-justify-between liq-gap-1">
            <AmountInput
              inputName="firstAmount"
              inputValue={formik.values.firstAmount}
              amountError={amountErrorFirstInput}
              disabled={false}
              onInputDebounceChange={handleOnChangeFirstAmount}
              onInputChange={handleChange}
              onBlur={handleBlur}
            />
            <TokenSelector
              name={'firstToken'}
              disabled={isPendingRate}
              options={fromOptions}
              areOptionsLoading={isTokensLoading}
              isMvxSelector={isFirstTokenMvx}
              isDestination={false}
              color="neutral-850"
              onChange={onChangeFirstSelect}
              onBlur={handleBlur}
              onMaxBtnClick={handleOnFirstMaxBtnChange}
              selectedOption={firstToken}
              onTokenSelectorDisplay={(visible) =>
                setIsTokenSelectorVisible(visible)
              }
            />
          </div>
        </AmountCard>
        <div className="liq-absolute liq-left-[6%] liq-top-[40%] -liq-mt-1 liq-z-10">
          {bridgeOnly && (
            <ToggleDirection onChangeDirection={handleChangeDirection} />
          )}
        </div>
        <AmountCard
          className={mxClsx(
            'liq-pb-8 liq-pt-6 hover:liq-bg-neutral-700/50 sm:liq-pb-6',
            {
              'liq-pointer-events-none': isTokenSelectorVisible
            }
          )}
        >
          <div className="liq-flex liq-items-center liq-gap-1">
            <span>To</span>
            <MvxAccountDisplay
              accountAddress={mvxAddress}
              chainIcon={safeImageUrl(mvxChain?.pngUrl)}
              username={username}
              accountExplorerUrl={`${options.mvxExplorerAddress}/accounts/${mvxAddress}`}
              showTag={true}
              onDisconnect={onMvxDisconnect}
              onConnect={onMvxConnect}
            />
          </div>
          {receiverAddressError && (
            <div className="liq-text-red-400 liq-text-xs liq-mt-1">
              {receiverAddressError}
            </div>
          )}
          {confirmRateError && (
            <div className="liq-text-red-400 liq-text-xs liq-mt-1">
              {confirmRateError}
            </div>
          )}
          <div className="liq-flex liq-justify-between liq-gap-1">
            <AmountInput
              inputName="secondAmount"
              inputValue={formik.values.secondAmount}
              amountError={amountErrorSecondInput}
              disabled={false}
              onInputDebounceChange={handleOnChangeSecondAmount}
              onInputChange={handleChange}
              onBlur={handleBlur}
            />
            <TokenSelector
              name={'secondToken'}
              disabled={isPendingRate}
              omitDisableClass={true}
              options={toOptions}
              areOptionsLoading={isTokensLoading}
              isMvxSelector={isSecondTokenMvx}
              color="neutral-850"
              onChange={onChangeSecondSelect}
              onBlur={handleBlur}
              selectedOption={secondToken}
            />
          </div>
        </AmountCard>
        <div className="liq-flex liq-items-center liq-justify-center">
          {!mvxAddress && (
            <MvxConnectButton
              mvxAccountAddress={mvxAddress}
              icon={safeImageUrl(mvxChain?.pngUrl)}
              onClick={onMvxConnect}
            />
          )}
          {mvxAddress && !isAuthenticated && (
            <BridgeConnectButton
              className="liq-w-full liq-rounded-xl liq-bg-neutral-850/50 liq-px-8 liq-py-3 liq-font-semibold liq-text-primary-200 liq-transition-colors liq-duration-200 hover:enabled:liq-bg-primary-700/80 disabled:liq-opacity-50"
              disabled={isPendingRate}
              activeChain={firstTokenChain}
            />
          )}
          {mvxAddress && isAuthenticated && (
            <MxButton
              type="submit"
              variant="neutral-850"
              className="liq-w-full disabled:liq-bg-neutral-850/50 liq-py-3 hover:enabled:liq-bg-primary !liq-text-primary-200"
              disabled={
                !hasAmounts ||
                isPendingRate ||
                !mvxAddress ||
                !namespaceSender ||
                hasError ||
                pendingSigning
              }
            >
              {hasAmounts && !pendingSigning && (
                <div className="liq-flex liq-justify-center liq-items-center liq-gap-2">
                  <div>Deposit on </div>
                  <img
                    src={safeImageUrl(mvxChain?.pngUrl)}
                    alt=""
                    className="liq-h-[1.5rem] liq-w-[1.5rem] liq-rounded-lg"
                  />
                  <div>MultiversX</div>
                </div>
              )}
              {!hasAmounts && !pendingSigning && (
                <span className="liq-text-neutral-100">Enter amount</span>
              )}

              {pendingSigning && (
                <div className="liq-flex liq-justify-center liq-items-center liq-gap-2">
                  <FontAwesomeIcon
                    icon={faSpinner}
                    spin
                    className="liq-mx-1 liq-flex liq-items-center"
                  />
                  <div>Depositing on</div>
                  <img
                    src={safeImageUrl(mvxChain?.pngUrl)}
                    alt=""
                    className="liq-h-[1.5rem] liq-w-[1.5rem] liq-rounded-lg"
                  />
                  <div>MultiversX</div>
                </div>
              )}
            </MxButton>
          )}
        </div>
        {namespaceSender && siginingTransactionsCount > 0 && (
          <div className="liq-flex liq-items-center liq-justify-center liq-text-neutral-300 liq-text-sm">
            <div>
              You will be asked to sign {siginingTransactionsCount}{' '}
              {siginingTransactionsCount > 1 ? 'transactions' : 'transaction'}{' '}
              on your wallet
            </div>
          </div>
        )}
      </form>
    </>
  );
};
