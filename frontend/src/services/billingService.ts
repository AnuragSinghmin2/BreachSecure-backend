import { apiClient } from './apiClient';
import {
  ApiResponse,
  BillingCheckoutSessionResponse,
  BillingCycle,
  BillingInvoiceDto,
  BillingSummaryDto,
  EntitlementsSummaryDto,
} from '@breachradar/shared';

export const billingService = {
  async getSummary(): Promise<BillingSummaryDto> {
    const res = await apiClient.get<ApiResponse<BillingSummaryDto>>('/billing/summary');
    if (!res.data.data) throw new Error('Failed to load billing summary');
    return res.data.data;
  },

  async getEntitlements(): Promise<EntitlementsSummaryDto> {
    const res = await apiClient.get<ApiResponse<EntitlementsSummaryDto>>('/billing/entitlements');
    if (!res.data.data) throw new Error('Failed to load entitlements');
    return res.data.data;
  },

  async createCheckoutSession(
    planSlug: 'free' | 'starter' | 'professional' | 'enterprise',
    billingCycle: BillingCycle
  ): Promise<BillingCheckoutSessionResponse> {
    const res = await apiClient.post<ApiResponse<BillingCheckoutSessionResponse>>(
      '/billing/checkout',
      { planSlug, billingCycle }
    );
    if (!res.data.data) throw new Error('Failed to initiate checkout');
    return res.data.data;
  },

  async completeTestModeCheckout(sessionId: string): Promise<{
    entitlements: EntitlementsSummaryDto;
    invoice: BillingInvoiceDto | null;
  }> {
    const res = await apiClient.post<
      ApiResponse<{ entitlements: EntitlementsSummaryDto; invoice: BillingInvoiceDto | null }>
    >('/billing/test-mode/complete-checkout', { sessionId });
    if (!res.data.data) throw new Error('Failed to complete test checkout');
    return res.data.data;
  },

  async changePlan(
    planSlug: 'free' | 'starter' | 'professional' | 'enterprise',
    billingCycle: BillingCycle
  ): Promise<{ entitlements: EntitlementsSummaryDto; invoice: BillingInvoiceDto | null }> {
    const res = await apiClient.post<
      ApiResponse<{ entitlements: EntitlementsSummaryDto; invoice: BillingInvoiceDto | null }>
    >('/billing/change-plan', { planSlug, billingCycle });
    if (!res.data.data) throw new Error('Failed to update plan');
    return res.data.data;
  },

  async cancelSubscription(immediate = false): Promise<{ entitlements: EntitlementsSummaryDto }> {
    const res = await apiClient.post<ApiResponse<{ entitlements: EntitlementsSummaryDto }>>(
      '/billing/cancel',
      { immediate }
    );
    if (!res.data.data) throw new Error('Failed to cancel subscription');
    return res.data.data;
  },

  async reactivateSubscription(): Promise<{ entitlements: EntitlementsSummaryDto }> {
    const res = await apiClient.post<ApiResponse<{ entitlements: EntitlementsSummaryDto }>>(
      '/billing/reactivate'
    );
    if (!res.data.data) throw new Error('Failed to reactivate subscription');
    return res.data.data;
  },

  async downloadReceipt(invoiceId: string): Promise<Blob> {
    const res = await apiClient.get(`/billing/invoices/${invoiceId}/receipt`, {
      responseType: 'blob',
    });
    return res.data;
  },
};
