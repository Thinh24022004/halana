import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { validateProfileForm, type ValidationResult } from '@/lib/validation'
import { useState, useEffect, useMemo } from 'react'

type Field = 'fullName' | 'email' | 'phone' | 'address'

interface ProfileFormProps {
  profileData: {
    fullName: string
    email: string
    phone: string
    address: string
  }
  isEditing: boolean
  onFieldChange: (field: string, value: string) => void
  onSave: () => void
  onCancel: () => void
  onUseCurrentLocation?: () => void
  locationStatus?: 'idle' | 'loading' | 'granted' | 'denied' | 'unsupported' | 'error'
  /** Errors returned by the server, keyed by field */
  serverErrors?: Partial<Record<Field, string>>
  isSaving?: boolean
}

const FIELDS: Array<{
  key: Field
  label: string
  placeholder: string
  hint: string
  type?: string
  inputMode?: 'text' | 'email' | 'tel'
  maxLength: number
  autoComplete: string
}> = [
  { key: 'fullName', label: 'Full Name', placeholder: 'Nguyễn Văn An', hint: '2-50 letters, Vietnamese accents allowed, no numbers', maxLength: 50, autoComplete: 'name' },
  { key: 'email', label: 'Email', placeholder: 'name@gmail.com', hint: 'Must end with a real domain such as .com or .vn', type: 'email', inputMode: 'email', maxLength: 254, autoComplete: 'email' },
  { key: 'phone', label: 'Phone Number', placeholder: '0901 234 567', hint: 'Vietnamese number: 10-digit mobile or 11-digit landline, +84 allowed', type: 'tel', inputMode: 'tel', maxLength: 20, autoComplete: 'tel' },
  { key: 'address', label: 'Address', placeholder: '12 Nguyễn Huệ, Quận 1, TP.HCM', hint: '5-200 characters including street and district', maxLength: 200, autoComplete: 'street-address' },
]

export function ProfileForm({
  profileData,
  isEditing,
  onFieldChange,
  onSave,
  onCancel,
  onUseCurrentLocation,
  locationStatus = 'idle',
  serverErrors = {},
  isSaving = false,
}: ProfileFormProps) {
  const validation = useMemo<Record<string, ValidationResult>>(() => validateProfileForm(profileData), [profileData])
  const isFormValid = Object.values(validation).every((r) => r.isValid)
  // Only show a field's error once the user has changed it (or tried to save)
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({})
  const [triedSave, setTriedSave] = useState(false)

  useEffect(() => {
    if (!isEditing) {
      setTouched({})
      setTriedSave(false)
    }
  }, [isEditing])

  const errorFor = (field: Field): string | null => {
    if (!isEditing) return null
    if (serverErrors[field]) return serverErrors[field]!
    if (!touched[field] && !triedSave) return null
    return validation[field]?.errors[0] || null
  }

  /** "Did you mean name@gmail.com?" -> clickable fix */
  const suggestion = (field: Field): string | null => {
    const err = errorFor(field)
    if (field !== 'email' || !err) return null
    const full = /^Did you mean (.+)\?$/.exec(err)?.[1]
    if (full) return full
    const tld = /Did you mean "\.(\w+)"\?$/.exec(err)?.[1]
    if (tld) return profileData.email.trim().replace(/\.[a-z]+$/i, `.${tld}`)
    return null
  }

  const handleSave = () => {
    setTriedSave(true)
    if (isFormValid) onSave()
  }

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {FIELDS.map((f) => {
          const error = errorFor(f.key)
          const fix = suggestion(f.key)
          const id = `profile-${f.key}`
          return (
            <div key={f.key}>
              <label htmlFor={id} className="block text-sm font-medium mb-2 text-gray-700">{f.label}</label>
              <Input
                id={id}
                type={f.type ?? 'text'}
                inputMode={f.inputMode}
                autoComplete={f.autoComplete}
                maxLength={f.maxLength}
                placeholder={f.placeholder}
                value={profileData[f.key]}
                onChange={(e) => onFieldChange(f.key, e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, [f.key]: true }))}
                disabled={!isEditing}
                aria-invalid={!!error}
                aria-describedby={`${id}-help`}
                className={`border-gray-300 focus:border-orange-600 focus:ring-orange-600 h-11 rounded-lg ${error ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`}
              />
              <div id={`${id}-help`}>
                {error ? (
                  <p className="text-red-500 text-sm mt-1">
                    {error}
                    {fix ? (
                      <button
                        type="button"
                        className="ml-2 font-semibold text-orange-600 underline underline-offset-2 hover:text-orange-700"
                        onClick={() => onFieldChange('email', fix)}
                      >
                        Use {fix}
                      </button>
                    ) : null}
                  </p>
                ) : isEditing ? (
                  <p className="text-gray-500 text-xs mt-1">{f.hint}</p>
                ) : null}
              </div>

              {f.key === 'address' ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    onClick={onUseCurrentLocation}
                    disabled={!onUseCurrentLocation || locationStatus === 'loading'}
                    title="Update your saved location using GPS"
                  >
                    {locationStatus === 'loading' ? 'Getting location…' : 'Use current location'}
                  </Button>
                  <div className="text-xs text-gray-500">
                    {locationStatus === 'denied'
                      ? 'Permission denied. You can still save an address.'
                      : locationStatus === 'unsupported'
                        ? 'GPS is not supported on this device/browser.'
                        : locationStatus === 'error'
                          ? 'Failed to update location. Please try again.'
                          : locationStatus === 'granted'
                            ? 'Saved GPS location.'
                            : 'Optional: save GPS to improve ETA everywhere.'}
                  </div>
                </div>
              ) : null}
            </div>
          )
        })}
      </div>

      {isEditing && (
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            variant="ghost"
            className="border border-gray-300 bg-white hover:bg-gray-100 text-gray-700"
            onClick={onCancel}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            className={`${isFormValid ? 'bg-orange-600 hover:bg-orange-700' : 'bg-gray-400 cursor-not-allowed'} text-white`}
            onClick={handleSave}
            disabled={isSaving}
            title={isFormValid ? undefined : 'Fix the highlighted fields first'}
          >
            {isSaving ? 'Saving…' : 'Save Changes'}
          </Button>
        </div>
      )}
    </>
  )
}
