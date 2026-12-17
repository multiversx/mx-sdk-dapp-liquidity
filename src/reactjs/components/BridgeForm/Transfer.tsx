import type { IPlainTransactionObject } from '@multiversx/sdk-core';
import { formatAmount } from '@multiversx/sdk-dapp-utils/out/helpers/formatAmount';
import { useAppKitNetwork } from '@reown/appkit/react';
import { AxiosError } from 'axios';
import debounce from 'lodash/debounce';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { useBridgeTokenSelection } from './hooks/useBridgeTokenSelection';
import { MVX_CHAIN_IDS } from '../../../constants';
import { getApiURL, safeImageUrl } from '../../../helpers';
import { ChainType } from '../../../types/chainType';
import { ProviderType } from '../../../types/providerType.ts';
import { ServerTransaction } from '../../../types/transaction';
import { useWeb3App } from '../../context/useWeb3App';
import {
  sameBridgeApiChainId,
  toBridgeApiChainId
} from '../../helpers/resolveBridgeApiChainId';
import { useSendTransactions } from '../../hooks';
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

export const Transfer = ({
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
  const [isTokenSelectorVisible, setIsTokenSelectorVisible] = useState(false);
  const [forceRefetchRate, setForceRefetchRate] = useState(1);
  const [siginingTransactionsCount, setSigningTransactionsCount] =
    useState<number>(0);
  const [latestTransactions, setLatestTransactions] = useState<
    ServerTransaction[]
  >([]);
  const account = useAccount();
  const { switchNetwork } = useAppKitNetwork();
  const invalidateHistoryQuery = useInvalidateHistoryQuery();
  const {
    options,
    supportedChains: sdkChains,
    nativeAuthToken,
    bridgeOnly
  } = useWeb3App();
  const chainId = useGetChainId();
  const bridgeApiChainId = useBridgeApiChainId();
  const sendTransactions = useSendTransactions();

  const {
    signMvxTransactions,
    resetMvxTransactionHash,
    latestMvxTransactionHash
  } = useWeb3App();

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
    fromTokens: mvxTokensWithBalances,
    toTokens: evmTokensWithBalances,
    firstTokenIdentifier,
    secondTokenIdentifier,
    forcedDestinationTokenSymbol,
    isTokensLoading,
    mvxChainId,
    callbackRoute,
    onNavigate
  });

  const handleChangeDirection = () => {
    handleTokenChangeDirection();
    onChangeDirection();
  };

  const [firstAmount, setFirstAmount] = useState(firstTokenAmount ?? '');
  const [secondAmount, setSecondAmount] = useState(secondTokenAmount ?? '');

  // Dynamically determine if selectors show MVX tokens based on current token chain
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

  // Withdraw is MVX → destination; chain metadata for the non-MVX leg is secondToken.
  const secondTokenChain = useMemo(() => {
    if (!secondToken) {
      return selectedChainOption;
    }
    return (
      chains.find((chain) =>
        sameBridgeApiChainId(chain.chainId, secondToken.chainId)
      ) ?? selectedChainOption
    );
  }, [secondToken?.chainId, chains, selectedChainOption]);

  const bridgeToChainId = useMemo(
    () => toBridgeApiChainId(secondToken?.chainId) ?? bridgeApiChainId,
    [secondToken?.chainId, bridgeApiChainId]
  );

  // Disconnect the previous namespace when the "To" chain type changes (e.g. SUI → EVM).
  // Covers token selection, direction toggle, and any other path that changes chainType.
  useDisconnectOnChainTypeChange(secondTokenChain?.chainType);

  // Namespace-scoped receiver: ensures the SUI address can't leak into an EVM receiver slot
  // (and vice-versa) during cross-namespace switches.
  // Called after secondTokenChain is resolved so the correct chainType is always passed.
  const namespaceReceiver = useNamespaceAddress(secondTokenChain?.chainType);

  const bridgeAddress = namespaceReceiver;
  const isAuthenticated = account.isConnected && Boolean(namespaceReceiver);

  const hasAmounts = firstAmount !== '' && secondAmount !== '';

  const fetchRateDebounced = useCallback(
    debounce(async (amount: string) => {
      if (
        !amount ||
        !Number(amount) ||
        !namespaceReceiver ||
        !firstToken?.address ||
        !secondToken?.address ||
        !selectedChainOption ||
        !bridgeToChainId
      ) {
        return;
      }

      getRate({
        nativeAuthToken: nativeAuthToken ?? '',
        body: {
          tokenIn: firstToken.address,
          amountIn: amount,
          fromChainId: mvxChainId,
          tokenOut: secondToken.address,
          toChainId: bridgeToChainId
        }
      });
    }, 500),
    [
      namespaceReceiver,
      bridgeToChainId,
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

  const onSubmit = useCallback(
    async ({ transactions }: { transactions: ServerTransaction[] }) => {
      setSigningTransactionsCount(() => transactions.length);

      try {
        if (!signMvxTransactions) {
          throw new Error('signMvxTransactions function is not provided');
        }

        await signMvxTransactions(
          transactions as unknown as IPlainTransactionObject[]
        );
        setLatestTransactions(transactions);
      } catch (e) {
        console.error(e);
        toast.dismiss();
        toast.error('Transaction cancelled');
        onFailedSentTransaction?.('Transaction cancelled');
        setSigningTransactionsCount(0);
        resetSwapForm();
        handleOnChangeFirstAmount('');
        handleOnChangeSecondAmount('');
      }
    },
    [
      bridgeAddress,
      handleOnChangeFirstAmount,
      handleOnChangeSecondAmount,
      nativeAuthToken,
      onSuccess,
      signMvxTransactions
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
    sender: mvxAddress ?? '',
    receiver: namespaceReceiver ?? '',
    firstToken,
    firstAmount,
    fromChainId: mvxChainId,
    toChainId: bridgeToChainId,
    secondToken,
    secondAmount,
    setForceRefetchRate,
    senderChainType: ChainType.mvx,
    receiverChainType: secondTokenChain?.chainType,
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

  useEffect(() => {
    if (latestMvxTransactionHash) {
      try {
        const txHash = latestMvxTransactionHash;
        sendTransactions({
          transactions: latestTransactions.map((tx) => ({
            ...tx,
            txHash,
            receiver: namespaceReceiver
          })),
          provider: rate?.provider ?? ProviderType.None,
          url: getApiURL() ?? '',
          token: nativeAuthToken ?? ''
        });
        onSuccessfullySentTransaction?.([txHash]);
      } catch (err) {
        console.error('Error while sending transactions:', err);
        onFailedSentTransaction?.(
          'An error occurred while sending the transaction'
        );
        return;
      } finally {
        resetMvxTransactionHash?.();
        setLatestTransactions([]);
      }
    }
  }, [
    latestMvxTransactionHash,
    latestTransactions,
    namespaceReceiver,
    nativeAuthToken,
    onFailedSentTransaction,
    onSuccessfullySentTransaction,
    rate?.provider,
    resetMvxTransactionHash,
    sendTransactions
  ]);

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
            <BridgeAccountDisplay
              disabled={isPendingRate}
              activeChain={secondTokenChain}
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
              activeChain={secondTokenChain}
            />
          )}
          {mvxAddress && isAuthenticated && (
            <MxButton
              data-testid="submit-button"
              type="submit"
              variant="neutral-850"
              className="liq-w-full disabled:liq-bg-neutral-850/50 liq-py-3 hover:enabled:liq-bg-primary !liq-text-primary-200"
              disabled={
                !hasAmounts ||
                isPendingRate ||
                !mvxAddress ||
                !namespaceReceiver ||
                hasError
              }
            >
              {hasAmounts && (
                <div className="liq-flex liq-justify-center liq-items-center liq-gap-2">
                  <div>Transfer to </div>
                  <img
                    src={safeImageUrl(secondTokenChain?.pngUrl)}
                    alt=""
                    className="liq-h-[1.5rem] liq-w-[1.5rem] liq-rounded-lg"
                  />
                  <div>{secondTokenChain?.networkName}</div>
                </div>
              )}
              {!hasAmounts && (
                <span className="liq-text-neutral-100">Enter amount</span>
              )}
            </MxButton>
          )}
        </div>
        {namespaceReceiver && siginingTransactionsCount > 0 && (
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
