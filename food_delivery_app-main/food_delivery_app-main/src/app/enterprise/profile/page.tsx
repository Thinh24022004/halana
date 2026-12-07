"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useToast } from "@/contexts/toast-context";
import { useAccountHeader } from "@/hooks/account-hooks";
import { buildAuthHeader, getAuthToken } from "@/lib/auth-helpers";
import { getServerApiBase } from "@/lib/http";
import { User, Camera, Save } from "lucide-react";
import Image from "next/image";
import { EnterprisePageHeader } from "@/components/enterprise/EnterprisePageHeader";
import { mergeClasses } from "@/lib/utils";
import {
  normalizePhone,
  validateAddress,
  validateEmail,
  validateImageFile,
  validateOpeningHours,
  validatePhone,
  validateShopName,
} from "@/lib/validation";

/** Match admin Edit Enterprise field density. Resets shadcn Input ring/offset so focus is a single ring, not stacked on defaults. */
const profileFieldClass = mergeClasses(
  "block h-8 w-full rounded border border-slate-300 bg-gradient-to-b from-slate-100/35 to-white px-2.5 text-[13px] leading-8 text-slate-900",
  "shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]",
  "placeholder:text-slate-400",
  "transition-[box-shadow,border-color] duration-150",
  "ring-0 ring-offset-0",
  "focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/35 focus:ring-offset-0",
  "focus-visible:outline-none focus-visible:border-blue-500 focus-visible:ring-1 focus-visible:ring-blue-500/35 focus-visible:ring-offset-0",
  "disabled:cursor-not-allowed disabled:opacity-50"
);

type EnterpriseProfileBaseline = {
  enterpriseName: string;
  email: string;
  address: string;
  phoneNumber: string;
  description: string;
  openHours: string;
  closeHours: string;
  avatar: string;
};

function normalizeBaseline(input: {
  enterpriseName: string;
  email: string;
  address: string;
  phoneNumber: string;
  description: string;
  openHours: string;
  closeHours: string;
  avatar: string;
}): EnterpriseProfileBaseline {
  return {
    enterpriseName: input.enterpriseName.trim(),
    email: input.email.trim().toLowerCase(),
    address: input.address.trim(),
    phoneNumber: input.phoneNumber.trim(),
    description: input.description.trim(),
    openHours: input.openHours.trim(),
    closeHours: input.closeHours.trim(),
    avatar: input.avatar.trim(),
  };
}

function baselineEqual(a: EnterpriseProfileBaseline, b: EnterpriseProfileBaseline): boolean {
  return (
    a.enterpriseName === b.enterpriseName &&
    a.email === b.email &&
    a.address === b.address &&
    a.phoneNumber === b.phoneNumber &&
    a.description === b.description &&
    a.openHours === b.openHours &&
    a.closeHours === b.closeHours &&
    a.avatar === b.avatar
  );
}

type ProfileField = "enterpriseName" | "email" | "address" | "phoneNumber" | "description" | "hours";

/** Server error `field` -> form field */
const SERVER_FIELD: Record<string, ProfileField> = {
  EnterpriseName: "enterpriseName",
  Email: "email",
  Address: "address",
  PhoneNumber: "phoneNumber",
  Description: "description",
  OpenHours: "hours",
  CloseHours: "hours",
};

const DESCRIPTION_MAX = 500;

function FieldMessage({ error, hint }: { error?: string; hint?: string }) {
  if (error) return <p className="mt-1 text-[12px] font-medium text-red-600">{error}</p>;
  return hint ? <p className="mt-1 text-[12px] text-slate-500">{hint}</p> : null;
}

const invalidClass = "border-red-500 focus:border-red-500 focus:ring-red-500/35 focus-visible:border-red-500 focus-visible:ring-red-500/35";

export default function EnterpriseProfile() {
  const [enterpriseName, setEnterpriseName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [description, setDescription] = useState("");
  const [openHours, setOpenHours] = useState("");
  const [closeHours, setCloseHours] = useState("");
  const [avatar, setAvatar] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  const { showToast } = useToast();
  const accountHeader = useAccountHeader();
  const profileBaselineRef = useRef<EnterpriseProfileBaseline | null>(null);

  // Field errors (same rules as the server: src/lib/validation.ts <-> backend common/validation.ts)
  const [errors, setErrors] = useState<Partial<Record<ProfileField, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<ProfileField, boolean>>>({});

  const computeErrors = useCallback((): Partial<Record<ProfileField, string>> => {
    const out: Partial<Record<ProfileField, string>> = {};
    const first = (r: { errors: string[] }) => r.errors[0];
    out.enterpriseName = first(validateShopName(enterpriseName));
    out.email = first(validateEmail(email));
    out.address = first(validateAddress(address));
    out.phoneNumber = first(validatePhone(phoneNumber));
    if (description.trim().length > DESCRIPTION_MAX) out.description = `Description must be at most ${DESCRIPTION_MAX} characters`;
    if (openHours || closeHours) out.hours = first(validateOpeningHours(openHours, closeHours));
    return Object.fromEntries(Object.entries(out).filter(([, v]) => !!v));
  }, [enterpriseName, email, address, phoneNumber, description, openHours, closeHours]);

  // Re-validate touched fields as the user types
  useEffect(() => {
    const all = computeErrors();
    setErrors((prev) => {
      const next: Partial<Record<ProfileField, string>> = {};
      for (const k of Object.keys(touched) as ProfileField[]) if (all[k]) next[k] = all[k];
      // keep server errors for untouched fields
      for (const k of Object.keys(prev) as ProfileField[]) if (!touched[k] && prev[k]) next[k] = prev[k];
      return next;
    });
  }, [computeErrors, touched]);

  const touch = (field: ProfileField) => setTouched((t) => (t[field] ? t : { ...t, [field]: true }));

  // Get current profile data
  const fetchProfile = useCallback(async () => {
    try {
      const base = getServerApiBase();
      const res = await fetch(`${base}/enterprise/profile`, {
        headers: { ...buildAuthHeader() },
        cache: "no-store",
      });
      if (!res.ok) {
        showToast("Failed to load profile data", "error");
        return;
      }
      const { enterprise } = await res.json();
      setEnterpriseName(enterprise.EnterpriseName || "");
      setEmail(enterprise.account.Email || "");
      setAddress(enterprise.Address || "");
      setPhoneNumber(enterprise.PhoneNumber || "");
      setDescription(enterprise.Description || "");
      setOpenHours(enterprise.OpenHours || "");
      setCloseHours(enterprise.CloseHours || "");
      const avatarUrl = enterprise.account.Avatar || accountHeader.avatar || "";
      setAvatar(avatarUrl);
      profileBaselineRef.current = normalizeBaseline({
        enterpriseName: enterprise.EnterpriseName || "",
        email: enterprise.account.Email || "",
        address: enterprise.Address || "",
        phoneNumber: enterprise.PhoneNumber || "",
        description: enterprise.Description || "",
        openHours: enterprise.OpenHours || "",
        closeHours: enterprise.CloseHours || "",
        avatar: avatarUrl,
      });
    } catch (error) {
      console.error("Error fetching profile:", error);
      showToast("Failed to load profile data", "error");
    }
  }, [accountHeader.avatar, showToast]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // Sync avatar with accountHeader like navbar
  useEffect(() => {
    if (accountHeader.avatar) {
      setAvatar(accountHeader.avatar);
      if (profileBaselineRef.current) {
        profileBaselineRef.current = {
          ...profileBaselineRef.current,
          avatar: accountHeader.avatar.trim(),
        };
      }
    }
  }, [accountHeader.avatar]);

  // Handle avatar upload - using same approach as ProfileSummary
  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    // JPG / PNG / WEBP, max 2 MB, at least 100x100 px (the server re-checks the content)
    const check = await validateImageFile(file, "avatar");
    if (!check.isValid) {
      showToast(check.errors[0], "error", 5000);
      input.value = "";
      return;
    }

    setIsUploadingAvatar(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const token = getAuthToken();
      const base = getServerApiBase();
      const res = await fetch(`${base}/auth/avatar`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form
      });
      
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || 'Upload failed');
      }
      
      const json = await res.json();
      if (json?.url) {
        const url = String(json.url).trim();
        setAvatar(url);
        showToast("Avatar updated successfully!", "success");
        if (profileBaselineRef.current) {
          profileBaselineRef.current = { ...profileBaselineRef.current, avatar: url };
        }
      }
    } catch (error) {
      console.error("Error uploading avatar:", error);
      showToast(error instanceof Error ? error.message : "Failed to upload avatar", "error");
    } finally {
      setIsUploadingAvatar(false);
      input.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    // Client-side validation: highlight every invalid field at once
    const found = computeErrors();
    if (Object.keys(found).length) {
      setTouched({ enterpriseName: true, email: true, address: true, phoneNumber: true, description: true, hours: true });
      setErrors(found);
      showToast(`Please fix ${Object.keys(found).length} highlighted field${Object.keys(found).length === 1 ? "" : "s"}`, "error");
      setIsLoading(false);
      return;
    }
    const emailTrim = email.trim().toLowerCase();

    const nextBaseline = normalizeBaseline({
      enterpriseName,
      email: emailTrim,
      address,
      phoneNumber,
      description,
      openHours,
      closeHours,
      avatar,
    });
    if (
      profileBaselineRef.current &&
      baselineEqual(profileBaselineRef.current, nextBaseline)
    ) {
      showToast("No changes detected", "info");
      setIsLoading(false);
      return;
    }

    try {
      const payload = {
        EnterpriseName: enterpriseName.trim(),
        Address: address.trim(),
        PhoneNumber: phoneNumber.trim(),
        Email: emailTrim,
        Description: description.trim(),
        OpenHours: openHours,
        CloseHours: closeHours,
        AvatarURL: avatar,
      };

      const base = getServerApiBase();
      const res = await fetch(`${base}/enterprise/profile`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...buildAuthHeader(),
        },
        body: JSON.stringify(payload),
        cache: "no-store",
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          message?: string | string[];
          field?: string;
        };
        const raw = errBody?.message;
        const msg =
          Array.isArray(raw) ? raw[0] : raw || "Failed to update profile";
        // Show server-side errors under the matching field
        const field = errBody?.field ? SERVER_FIELD[errBody.field] : undefined;
        if (field) setErrors((prev) => ({ ...prev, [field]: msg }));
        showToast(msg, "error");
      } else {
        showToast("Profile updated successfully!", "success");
        setEmail(emailTrim);
        if (phoneNumber.trim()) setPhoneNumber(normalizePhone(phoneNumber.trim()));
        setErrors({});
        setTouched({});
        profileBaselineRef.current = nextBaseline;
      }
    } catch (error) {
      console.error("Error updating profile:", error);
      showToast("Failed to update profile", "error");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full space-y-6 pb-10">
      <EnterprisePageHeader
        title="Enterprise Profile"
        description="Manage your business information"
      />

      <div className="flex flex-wrap items-center gap-6 border-b border-slate-200 pb-6">
        <div className="relative shrink-0">
          <div className="h-24 w-24 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
            {avatar ? (
              <Image
                src={avatar}
                alt="Avatar"
                width={96}
                height={96}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-slate-200">
                <User className="h-8 w-8 text-slate-400" />
              </div>
            )}
          </div>
          <label className="absolute -bottom-1 -right-1 cursor-pointer rounded-full bg-sky-600 p-2 text-white shadow transition-colors hover:bg-sky-700">
            <Camera className="h-4 w-4" />
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={handleAvatarUpload}
              className="hidden"
              disabled={isUploadingAvatar}
            />
          </label>
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-slate-900">{enterpriseName || "Enterprise Name"}</p>
          <p className="text-[13px] text-slate-600">{email}</p>
          <p className="mt-0.5 text-[12px] text-slate-500">Business Account</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Photo: JPG, PNG or WEBP · max 2 MB · at least 100×100 px</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 gap-x-10 gap-y-4 lg:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-slate-800">
              Enterprise Name <span className="text-red-500">*</span>
            </label>
            <Input
              type="text"
              value={enterpriseName}
              onChange={(e) => setEnterpriseName(e.target.value)}
              onBlur={() => touch("enterpriseName")}
              className={mergeClasses(profileFieldClass, errors.enterpriseName && invalidClass)}
              placeholder="e.g. Phở Hà Nội 24h"
              aria-invalid={!!errors.enterpriseName}
              maxLength={80}
            />
            <FieldMessage error={errors.enterpriseName} hint="2-80 characters" />
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-slate-800">
              Email Address <span className="text-red-500">*</span>
            </label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => touch("email")}
              className={mergeClasses(profileFieldClass, errors.email && invalidClass)}
              placeholder="shop@gmail.com"
              autoComplete="email"
              aria-invalid={!!errors.email}
              maxLength={254}
            />
            <FieldMessage error={errors.email} hint="Used for sign-in, must be unique and end with a real domain such as .com or .vn" />
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-slate-800">
              Business Address <span className="text-red-500">*</span>
            </label>
            <Input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              onBlur={() => touch("address")}
              className={mergeClasses(profileFieldClass, errors.address && invalidClass)}
              placeholder="12 Lê Lợi, Quận 1, TP.HCM"
              aria-invalid={!!errors.address}
              maxLength={200}
            />
            <FieldMessage error={errors.address} hint="5-200 characters including street and district" />
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-slate-800">
              Phone Number <span className="text-red-500">*</span>
            </label>
            <Input
              type="tel"
              inputMode="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              onBlur={() => touch("phoneNumber")}
              className={mergeClasses(profileFieldClass, errors.phoneNumber && invalidClass)}
              placeholder="0901 234 567"
              aria-invalid={!!errors.phoneNumber}
              maxLength={20}
            />
            <FieldMessage error={errors.phoneNumber} hint="10-digit mobile or 11-digit landline, +84 allowed" />
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-slate-800">Opening Hours</label>
            <Input
              type="time"
              value={openHours}
              onChange={(e) => { setOpenHours(e.target.value); touch("hours") }}
              className={mergeClasses(profileFieldClass, errors.hours && invalidClass)}
              aria-invalid={!!errors.hours}
            />
            <FieldMessage error={errors.hours} hint="Closing after midnight is allowed (e.g. 18:00 → 02:00)" />
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-slate-800">Closing Hours</label>
            <Input
              type="time"
              value={closeHours}
              onChange={(e) => { setCloseHours(e.target.value); touch("hours") }}
              className={mergeClasses(profileFieldClass, errors.hours && invalidClass)}
              aria-invalid={!!errors.hours}
            />
          </div>

          <div className="lg:col-span-2">
            <label className="mb-1.5 block text-[13px] font-semibold text-slate-800">Business Description</label>
            <textarea
              value={description}
              onChange={(e) => { setDescription(e.target.value); touch("description") }}
              className={mergeClasses(
                "min-h-[8rem] w-full resize-y rounded border border-slate-300 bg-gradient-to-b from-slate-100/35 to-white px-2.5 py-2 text-[13px] leading-snug text-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/35",
                errors.description && invalidClass
              )}
              rows={5}
              placeholder="Describe your business..."
              maxLength={DESCRIPTION_MAX}
            />
            <FieldMessage error={errors.description} hint={`${description.length}/${DESCRIPTION_MAX} characters`} />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-6">
          <Button
            type="submit"
            disabled={isLoading}
            className="h-8 shrink-0 rounded-md bg-emerald-600 px-3 text-[12px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <div className="mr-1.5 h-3.5 w-3.5 animate-spin rounded-full border-b-2 border-white" />
                Saving...
              </>
            ) : (
              <>
                <Save className="mr-1.5 h-3.5 w-3.5" />
                Save Profile
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
