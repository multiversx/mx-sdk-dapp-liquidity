import axios from 'axios';
import { checkAccount } from '../checkAccount';
import { getTokensBalances } from '../getTokensBalances';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('API path and query encoding', () => {
  const url = 'https://api.example.com';

  beforeEach(() => {
    mockedAxios.get.mockReset();
    mockedAxios.get.mockResolvedValue({ data: [] });
  });

  it('checkAccount encodes walletAddress and chainId in the query string', async () => {
    await checkAccount({
      url,
      walletAddress: '0xabc&chainId=999',
      chainId: '1#x',
      nativeAuthToken: 'token'
    });

    expect(mockedAxios.get).toHaveBeenCalledWith(
      '/user/checkAccount?walletAddress=0xabc%26chainId%3D999&chainId=1%23x',
      expect.objectContaining({ baseURL: url })
    );
  });

  it('getTokensBalances encodes path segments so they cannot traverse', async () => {
    await getTokensBalances({
      url,
      userAddress: '../../admin',
      chainId: '1?x=y',
      nativeAuthToken: 'token'
    });

    expect(mockedAxios.get).toHaveBeenCalledWith(
      '/tokens/balances/..%2F..%2Fadmin/1%3Fx%3Dy',
      expect.objectContaining({ baseURL: url })
    );
  });

  it('leaves ordinary addresses and chain ids unchanged', async () => {
    await getTokensBalances({
      url,
      userAddress: '0xC65d8d96cddDB31328186EFA113a460b0Af9Ec63',
      chainId: '56',
      nativeAuthToken: 'token'
    });

    expect(mockedAxios.get).toHaveBeenCalledWith(
      '/tokens/balances/0xC65d8d96cddDB31328186EFA113a460b0Af9Ec63/56',
      expect.anything()
    );
  });
});
