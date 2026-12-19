import axios from 'axios';
import { passwordCheckerService } from '../services/passwordChecker.service';
import { PasswordAudit } from '../models/PasswordAudit';
import { setBreachProvider, resetBreachProvider, NotConfiguredBreachProvider } from '../providers';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('PasswordCheckerService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    passwordCheckerService.clearMemoryCache();
    setBreachProvider(new NotConfiguredBreachProvider());
  });

  afterAll(() => {
    resetBreachProvider();
  });

  it('queries HIBP range endpoint with 5-character prefix and Add-Padding header', async () => {
    const mockApiResponse = `0018A45C4D1DEF81644B54AB7F969B88D65:1\r\nC6008F9CAB4083784CBD1874F76618D2A97:2266677\r\nFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0\r\n`;
    mockedAxios.get.mockResolvedValueOnce({ data: mockApiResponse });

    const result = await passwordCheckerService.lookupRange('CBFDA');

    expect(mockedAxios.get).toHaveBeenCalledWith(
      'https://api.pwnedpasswords.com/range/CBFDA',
      expect.objectContaining({
        headers: expect.objectContaining({
          'Add-Padding': 'true',
          'User-Agent': 'BreachRadar-Password-Checker/1.0',
        }),
      })
    );

    expect(result.prefix).toBe('CBFDA');
    expect(result.suffixes).toHaveLength(2); // The :0 padding entry is filtered out
    expect(result.suffixes[0]).toEqual({
      suffix: '0018A45C4D1DEF81644B54AB7F969B88D65',
      count: 1,
    });
    expect(result.suffixes[1]).toEqual({
      suffix: 'C6008F9CAB4083784CBD1874F76618D2A97',
      count: 2266677,
    });
  });

  it('caches range response so duplicate queries do not hit external API twice', async () => {
    const mockApiResponse = `C6008F9CAB4083784CBD1874F76618D2A97:10\r\n`;
    mockedAxios.get.mockResolvedValueOnce({ data: mockApiResponse });

    // First call -> hits API
    const res1 = await passwordCheckerService.lookupRange('CBFDA');
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
    expect(res1.suffixes).toHaveLength(1);

    // Second call with same prefix (case-insensitive) -> served from cache
    const res2 = await passwordCheckerService.lookupRange('cbfda');
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
    expect(res2.suffixes).toEqual(res1.suffixes);
  });

  it('falls back to breach provider when external HIBP call fails', async () => {
    mockedAxios.get.mockRejectedValueOnce(new Error('Network offline or timed out'));

    const result = await passwordCheckerService.lookupRange('5BAA6');
    expect(result.prefix).toBe('5BAA6');
    expect(Array.isArray(result.suffixes)).toBe(true);
  });
});
