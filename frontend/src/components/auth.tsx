"use client";

import type React from "react";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarIcon, Upload, Eye, EyeOff, ArrowLeft } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { siteConfig } from "@/config/site.config";
import { toBirthDate } from "@/lib/dates";

interface FormData {
  // Required fields for registration
  email: string;
  password: string;
  confirmPassword: string;
  firstName: string;
  lastName: string;
  dateOfBirth: Date | undefined;
  gender: string;

  // Optional fields for registration
  nickname: string;
  aboutMe: string;
  avatar: File | null;
}

interface FormErrors {
  email?: string;
  password?: string;
  confirmPassword?: string;
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  gender?: string;
  general?: string;
}

export function AuthForm() {
  // State management for form mode and data
  const [isLogin, setIsLogin] = useState(true);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("");
  const router = useRouter();

  // Form data state with proper typing
  const [formData, setFormData] = useState<FormData>({
    email: "",
    password: "",
    confirmPassword: "",
    firstName: "",
    lastName: "",
    dateOfBirth: undefined,
    gender: "",
    nickname: "",
    aboutMe: "",
    avatar: null,
  });

  // Form validation errors
  const [errors, setErrors] = useState<FormErrors>({});

  // Avatar preview URL for uploaded images
  const [avatarPreview, setAvatarPreview] = useState<string>("");

  /**
   * Validates form data based on current mode (login/register)
   * Returns an object containing any validation errors
   */
  const validateForm = (): FormErrors => {
    const newErrors: FormErrors = {};

    // Email validation - required for both login and register
    if (!formData.email) {
      newErrors.email = "Email is required";
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = "Please enter a valid email address";
    }

    // Password validation - required for both modes
    if (!formData.password) {
      newErrors.password = "Password is required";
    } else if (
      !isLogin &&
      (formData.password.trim().length < 8 ||
        !/\p{Lu}/u.test(formData.password) ||
        !/\p{Ll}/u.test(formData.password) ||
        !/\p{N}/u.test(formData.password))
    ) {
      newErrors.password =
        "Use at least 8 characters with an uppercase letter, a lowercase letter and a number";
    }

    // Registration-specific validations
    if (!isLogin) {
      // Confirm password validation
      if (!formData.confirmPassword) {
        newErrors.confirmPassword = "Please confirm your password";
      } else if (formData.password !== formData.confirmPassword) {
        newErrors.confirmPassword = "Passwords do not match";
      }

      // Name validations
      if (!formData.firstName.trim()) {
        newErrors.firstName = "First name is required";
      }

      if (!formData.lastName.trim()) {
        newErrors.lastName = "Last name is required";
      }
      // Gender validation
      if (!formData.gender) {
        newErrors.gender = "Gender is required";
      }

      // Date of birth validation
      if (!formData.dateOfBirth) {
        newErrors.dateOfBirth = "Date of birth is required";
      } else {
        const today = new Date();
        const age = today.getFullYear() - formData.dateOfBirth.getFullYear();
        if (age < 13) {
          newErrors.dateOfBirth =
            "You must be at least 13 years old to register";
        }
      }
    }

    return newErrors;
  };

  /**
   * Handles input field changes and updates form data state
   */
  const handleInputChange = (
    field: keyof FormData,
    value: string | Date | File | null,
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));

    // Clear specific field error when user starts typing
    if (errors[field as keyof FormErrors]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  /**
   * Handles avatar file upload and creates preview URL
   */
  const handleAvatarUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Validate file type and size
      if (!file.type.startsWith("image/")) {
        setErrors((prev) => ({
          ...prev,
          general: "Please select a valid image file",
        }));
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        // 5MB limit
        setErrors((prev) => ({
          ...prev,
          general: "Image size must be less than 5MB",
        }));
        return;
      }

      handleInputChange("avatar", file);

      // Create preview URL
      const reader = new FileReader();
      reader.onload = (e) => {
        setAvatarPreview(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  /**
   * Handles form submission for both login and registration
   */
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    // Validate form data
    const validationErrors = validateForm();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsLoading(true);
    setErrors({});

    try {
      if (isLogin) {
        // Handle login logic here
        // TODO: Implement actual login API call
        await fetch(`${siteConfig.domain}/api/login`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify({
            identifier: formData.email,
            password: formData.password,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              // Read response as text first
              const text = await res.text();
              // Try to parse as JSON, fall back to plain text
              try {
                const errorData = JSON.parse(text);
                throw new Error(errorData.error || "Login failed");
              } catch {
                // If JSON parsing fails, check if text looks like JSON and extract error
                if (text.includes('"error"')) {
                  // Try to extract error message from malformed JSON
                  const errorMatch = text.match(/"error"\s*:\s*"([^"]+)"/);
                  if (errorMatch) {
                    throw new Error(errorMatch[1]);
                  }
                }
                throw new Error(text || "Login failed");
              }
            }
            return res.json();
          })
          .then((data) => {
            if (data.error) {
              setErrors({ general: data.error });
            } else {
              router.push("/");
            }
          })
          .catch((err) => {
            console.error(err);
            const errorMessage = String(err.message || err);
            if (errorMessage.includes("User is banned")) {
              router.push("/banned");
              return;
            }
            setErrors((prev) => ({
              ...prev,
              general: errorMessage,
            }));
          });
      } else {
        const avatarForm = new FormData();
        let avatarUrl = "";
        if (formData.avatar) {
          console.log(formData.avatar);
          avatarForm.append("file", formData.avatar);
          avatarForm.append("type", "avatar");
          await fetch(`${siteConfig.domain}/api/upload-file`, {
            method: "POST",
            body: avatarForm,
            credentials: "include",
          })
            .then(async (res) => {
              if (!res.ok) {
                // backend may return plain text error messages for bad requests
                const text = await res.text();
                throw new Error(text || "Upload failed");
              }
              return res.json();
            })
            .then((data) => (avatarUrl = data.avatarUrl))
            .catch((err) => {
              console.error(err);
              setErrors((prev) => ({
                ...prev,
                general: String(err.message || err),
              }));
            });
          // no avatar URL means the upload failed: do not register
          if (!avatarUrl) return;
        } else {
          avatarUrl = "/uploads/default.jpg";
        }

        await fetch(`${siteConfig.domain}/api/register`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify({
            email: formData.email,
            password: formData.password,
            firstName: formData.firstName,
            lastName: formData.lastName,
            dateOfBirth: formData.dateOfBirth
              ? toBirthDate(formData.dateOfBirth)
              : "",
            nickname: formData.nickname,
            aboutMe: formData.aboutMe,
            avatarUrl: avatarUrl,
            gender: formData.gender,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              // Read response as text first
              const text = await res.text();
              // Try to parse as JSON, fall back to plain text
              try {
                const errorData = JSON.parse(text);
                throw new Error(errorData.error || "Registration failed");
              } catch {
                // If JSON parsing fails, use the plain text
                throw new Error(text || "Registration failed");
              }
            }

            // For successful responses, try to parse as JSON, but handle non-JSON responses gracefully
            try {
              const data = await res.json();
              return data;
            } catch {
              // If JSON parsing fails, assume success and return a success message
              console.log("Registration successful but no JSON response");
              return { message: "Registration successful" };
            }
          })
          .then((data) => {
            console.log("Registration successful:", data);
            // After successful registration, switch to login mode
            setIsLogin(true);
            setFormData({
              email: formData.email, // Keep the email to make login easier
              password: "",
              confirmPassword: "",
              firstName: "",
              lastName: "",
              dateOfBirth: undefined,
              gender: "",
              nickname: "",
              aboutMe: "",
              avatar: null,
            });
            setAvatarPreview("");
          })
          .catch((err) => {
            console.error(err);
            // Convert backend error messages to user-friendly messages
            let errorMessage = String(err.message || err);
            if (
              errorMessage.includes("User already exists") ||
              errorMessage.includes("Status Conflict")
            ) {
              errorMessage =
                "An account with this email already exists. Please use a different email or try logging in.";
            } else if (
              errorMessage.includes("404") ||
              errorMessage.includes("not found")
            ) {
              errorMessage =
                "Registration service is currently unavailable. Please try again later.";
            }
            setErrors((prev) => ({ ...prev, general: errorMessage }));
          });
      }

      // Simulate API call delay
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } catch {
      setErrors({ general: "An error occurred. Please try again." });
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Handles forgot password form submission
   */
  const handleForgotPassword = async (event: React.FormEvent) => {
    event.preventDefault();

    // Validate email
    if (!forgotPasswordEmail) {
      setErrors({ email: "Email is required" });
      return;
    }

    if (!/\S+@\S+\.\S+/.test(forgotPasswordEmail)) {
      setErrors({ email: "Please enter a valid email address" });
      return;
    }

    setIsLoading(true);
    setErrors({});

    try {
      // Handle password reset logic here
      console.log("Password reset request for:", forgotPasswordEmail);
      // TODO: Implement actual password reset API call (backend dyalek)

      // Simulate API call delay
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // Show success message (you can customize this)
      setErrors({
        general: "Password reset instructions have been sent to your email.",
      });
    } catch {
      setErrors({ general: "An error occurred. Please try again." });
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Resets form when switching between login and register modes
   */
  const handleModeSwitch = (value: string) => {
    const newIsLogin = value === "login";
    setIsLogin(newIsLogin);
    setErrors({});
    setIsForgotPassword(false);
    setForgotPasswordEmail("");

    // Reset form data when switching modes
    setFormData({
      email: "",
      password: "",
      confirmPassword: "",
      firstName: "",
      lastName: "",
      dateOfBirth: undefined,
      gender: "",
      nickname: "",
      aboutMe: "",
      avatar: null,
    });
    setAvatarPreview("");
  };

  const handleBackToLogin = () => {
    setIsForgotPassword(false);
    setForgotPasswordEmail("");
    setErrors({});
  };

  return (
    <main className="relative min-h-screen w-full overflow-x-clip bg-[#f4f3ed] text-[#171813] selection:bg-[#d9f59b] selection:text-[#171813]">
      <div className="pointer-events-none absolute inset-0 opacity-[0.22] [background-image:radial-gradient(#8b8c7e_0.65px,transparent_0.65px)] [background-size:18px_18px]" />
      <div className="relative grid min-h-screen w-full lg:grid-cols-[1.02fr_0.98fr]">
        <aside className="sticky top-0 hidden h-screen self-start flex-col justify-between overflow-hidden bg-[#171813] px-12 py-10 text-[#f4f3ed] lg:flex xl:px-16 xl:py-12">
          <div className="absolute -right-36 top-32 h-[34rem] w-[34rem] rounded-full border border-white/[0.08]" />
          <div className="absolute -right-16 top-52 h-[24rem] w-[24rem] rounded-full border border-white/[0.08]" />
          <div className="absolute -right-4 top-72 h-[14rem] w-[14rem] rounded-full bg-[#c8f169]" />
          <div className="absolute -right-16 top-[19rem] h-[18rem] w-[18rem] rounded-full bg-[#b3df54] blur-[1px]" />
          <div className="relative z-10 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#c8f169] text-xl font-black tracking-tighter text-[#171813]">
              k.
            </div>
            <span className="text-[1.65rem] font-black tracking-[-0.07em]">
              kinda
            </span>
          </div>

          <div className="relative z-10 mb-12 max-w-[34rem]">
            <p className="mb-6 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.28em] text-[#c8f169]">
              <span className="h-px w-8 bg-[#c8f169]" /> A place to feel closer
            </p>
            <h1 className="text-[4.4rem] font-semibold leading-[0.98] tracking-[-0.075em] xl:text-[5.6rem]">
              Life is better
              <br />
              when it's <span className="italic text-[#c8f169]">shared.</span>
            </h1>
            <p className="mt-7 max-w-sm text-[15px] leading-7 text-white/55">
              The little moments, the big thoughts, the people who just get you.
              Find your corner of the internet.
            </p>

            <div className="mt-12 max-w-[25rem] rotate-[-2deg] rounded-[1.65rem] border border-white/10 bg-white/[0.07] p-5 shadow-2xl shadow-black/20 backdrop-blur-sm">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#d9a9a0] text-sm font-bold text-[#39201d]">
                  M
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-white">maya.m</p>
                  <p className="mt-0.5 text-xs text-white/40">
                    just now · in your circle
                  </p>
                </div>
                <span className="text-xl text-[#c8f169]">✳</span>
              </div>
              <p className="mt-4 text-[15px] leading-6 text-white/85">
                “A reminder to make more time for the things that make you feel
                alive.”
              </p>
              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-white/45">
                <span>♡ 128 people felt this</span>
                <span className="text-[#c8f169]">Join the conversation ↗</span>
              </div>
            </div>
          </div>
          <div className="relative z-10 flex items-center justify-between text-[11px] font-medium tracking-wide text-white/35">
            <span>YOUR WORLD, A LITTLE CLOSER.</span>
            <span>© KINDA 2026</span>
          </div>
        </aside>

        <section className="relative flex min-h-screen items-center justify-center px-4 py-8 sm:px-8 lg:px-10 xl:px-16">
          <div className="absolute left-6 top-6 flex items-center gap-2 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#171813] text-lg font-black text-[#c8f169]">
              k.
            </span>
            <span className="text-2xl font-black tracking-[-0.07em]">
              kinda
            </span>
          </div>
          <Card className="my-16 w-full lg:my-0 max-w-[470px] rounded-[1.75rem] border border-[#e7e6de] bg-[#fffefa] shadow-[0_28px_90px_-42px_rgba(25,28,15,0.28)]">
            <CardHeader className="space-y-2 px-7 pb-5 pt-8 sm:px-10 sm:pt-10">
              <div className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-[#87945d]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#a9d64d]" />{" "}
                {isForgotPassword
                  ? "Account recovery"
                  : isLogin
                    ? "Good to have you back"
                    : "Make yourself at home"}
              </div>
              <CardTitle className="text-[2rem] font-semibold leading-tight tracking-[-0.055em] text-[#171813] sm:text-[2.35rem]">
                {isForgotPassword
                  ? "Reset your password"
                  : isLogin
                    ? "Welcome back."
                    : "Find your people."}
              </CardTitle>
              <CardDescription className="max-w-sm text-[13px] leading-6 text-[#85867c] text-pretty">
                {isForgotPassword
                  ? "Enter your email address and we'll send you instructions to reset your password"
                  : isLogin
                    ? "Sign in to your account to continue"
                    : "Create your account to get started"}
              </CardDescription>
            </CardHeader>

            <CardContent className="px-7 pb-8 sm:px-10 sm:pb-10">
              {isForgotPassword ? (
                // Forgot Password Form
                <div className="space-y-4">
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                    <div className="space-y-2">
                      <Label
                        className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                        htmlFor="forgot-email"
                      >
                        Email Address
                      </Label>
                      <Input
                        id="forgot-email"
                        type="email"
                        placeholder="Enter your email address"
                        value={forgotPasswordEmail}
                        onChange={(e) => {
                          setForgotPasswordEmail(e.target.value);
                          if (errors.email) {
                            setErrors((prev) => ({
                              ...prev,
                              email: undefined,
                            }));
                          }
                        }}
                        className={cn(
                          "h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35",
                          errors.email && "border-destructive",
                        )}
                        required
                      />
                      {errors.email && (
                        <p className="text-xs font-medium text-red-600">
                          {errors.email}
                        </p>
                      )}
                    </div>

                    {/* General message (success or error) */}
                    {errors.general && (
                      <p
                        className={cn(
                          "text-sm text-center",
                          errors.general.includes("sent")
                            ? "text-green-600"
                            : "text-destructive",
                        )}
                      >
                        {errors.general}
                      </p>
                    )}

                    <Button
                      type="submit"
                      className="h-12 w-full cursor-pointer rounded-xl bg-[#171813] text-sm font-semibold text-[#f8f8f3] shadow-[0_8px_18px_-10px_rgba(23,24,19,0.7)] transition hover:bg-[#34372b]"
                      disabled={isLoading}
                    >
                      {isLoading ? "Sending..." : "Send Reset Instructions"}
                    </Button>

                    <div className="text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-xs font-semibold text-[#77796d] underline-offset-4 hover:text-[#171813] hover:underline cursor-pointer"
                        onClick={handleBackToLogin}
                      >
                        <ArrowLeft className="h-4 w-4 mr-2" />
                        Back to Sign In
                      </Button>
                    </div>
                  </form>
                </div>
              ) : (
                <Tabs
                  value={isLogin ? "login" : "register"}
                  onValueChange={handleModeSwitch}
                >
                  {/* Tab navigation for switching between login and register */}
                  <TabsList className="mb-7 grid h-12 w-full grid-cols-2 rounded-xl bg-[#f0f0e9] p-1">
                    <TabsTrigger
                      value="login"
                      className="cursor-pointer rounded-lg text-sm font-semibold text-[#85867c] transition data-[state=active]:bg-[#fffefa] data-[state=active]:text-[#171813] data-[state=active]:shadow-sm"
                    >
                      Sign In
                    </TabsTrigger>
                    <TabsTrigger
                      value="register"
                      className="cursor-pointer rounded-lg text-sm font-semibold text-[#85867c] transition data-[state=active]:bg-[#fffefa] data-[state=active]:text-[#171813] data-[state=active]:shadow-sm"
                    >
                      Sign Up
                    </TabsTrigger>
                  </TabsList>

                  {/* Login Form */}
                  <TabsContent value="login" className="space-y-4">
                    <form onSubmit={handleSubmit} className="space-y-4">
                      {/* Email Field */}
                      <div className="space-y-2">
                        <Label
                          className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                          htmlFor="login-email"
                        >
                          Email
                        </Label>
                        <Input
                          id="login-email"
                          type="email"
                          placeholder="Enter your email"
                          value={formData.email}
                          onChange={(e) =>
                            handleInputChange("email", e.target.value)
                          }
                          className={cn(
                            "h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35",
                            errors.email && "border-destructive",
                          )}
                          required
                        />
                        {errors.email && (
                          <p className="text-xs font-medium text-red-600">
                            {errors.email}
                          </p>
                        )}
                      </div>

                      {/* Password Field with visibility toggle */}
                      <div className="space-y-2">
                        <Label
                          className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                          htmlFor="login-password"
                        >
                          Password
                        </Label>
                        <div className="relative">
                          <Input
                            id="login-password"
                            type={showPassword ? "text" : "password"}
                            placeholder="Enter your password"
                            value={formData.password}
                            onChange={(e) =>
                              handleInputChange("password", e.target.value)
                            }
                            className={cn(
                              "h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35",
                              errors.password && "border-destructive",
                              "pr-10",
                            )}
                            required
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-0 top-0 h-full rounded-r-xl px-3 py-2 text-[#85867c] hover:bg-transparent hover:text-[#171813]"
                            onClick={() => setShowPassword(!showPassword)}
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <Eye className="h-4 w-4 text-muted-foreground" />
                            )}
                          </Button>
                        </div>
                        {errors.password && (
                          <p className="text-xs font-medium text-red-600">
                            {errors.password}
                          </p>
                        )}
                      </div>

                      {/* General error message */}
                      {errors.general && (
                        <p className="rounded-xl bg-red-50 px-4 py-3 text-center text-xs font-medium text-red-700">
                          {errors.general}
                        </p>
                      )}

                      {/* Submit Button */}
                      <Button
                        type="submit"
                        className="h-12 w-full cursor-pointer rounded-xl bg-[#171813] text-sm font-semibold text-[#f8f8f3] shadow-[0_8px_18px_-10px_rgba(23,24,19,0.7)] transition hover:bg-[#34372b]"
                        disabled={isLoading}
                      >
                        {isLoading ? "Signing in..." : "Sign In"}
                      </Button>

                      <div className="text-center">
                        <Button
                          type="button"
                          variant="link"
                          className="text-xs font-semibold text-[#77796d] underline-offset-4 hover:text-[#171813] hover:underline cursor-pointer"
                          onClick={() => setIsForgotPassword(true)}
                        >
                          Forgot your password?
                        </Button>
                      </div>
                    </form>
                  </TabsContent>

                  {/* Registration Form */}
                  <TabsContent value="register" className="space-y-4">
                    <form onSubmit={handleSubmit} className="space-y-4">
                      {/* Avatar Upload Section (Optional) */}
                      <div className="space-y-2">
                        <Label className="text-[12px] font-semibold tracking-wide text-[#45473d]">
                          Profile Picture (Optional)
                        </Label>
                        <div className="flex items-center space-x-4">
                          <Avatar className="h-16 w-16 rounded-2xl border border-[#e5e5dc]">
                            <AvatarImage
                              src={
                                avatarPreview ||
                                `${siteConfig.domain}/uploads/default.jpg`
                              }
                            />
                            <AvatarFallback>
                              <Upload className="h-6 w-6 text-muted-foreground" />
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <Input
                              type="file"
                              accept="image/*"
                              onChange={handleAvatarUpload}
                              className="hidden"
                              id="avatar-upload"
                            />
                            <Label
                              htmlFor="avatar-upload"
                              className="cursor-pointer text-sm font-medium text-[#4e5144]"
                            >
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                asChild
                              >
                                <span>Choose Image</span>
                              </Button>
                            </Label>
                            <p className="text-xs text-muted-foreground mt-1">
                              Max 5MB, JPG/PNG only
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Email Field */}
                      <div className="space-y-2">
                        <Label
                          className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                          htmlFor="register-email"
                        >
                          Email *
                        </Label>
                        <Input
                          id="register-email"
                          type="email"
                          placeholder="Enter your email"
                          value={formData.email}
                          onChange={(e) =>
                            handleInputChange("email", e.target.value)
                          }
                          className={cn(
                            "h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35",
                            errors.email && "border-destructive",
                          )}
                          required
                        />
                        {errors.email && (
                          <p className="text-xs font-medium text-red-600">
                            {errors.email}
                          </p>
                        )}
                      </div>

                      {/* Name Fields */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label
                            className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                            htmlFor="firstName"
                          >
                            First Name *
                          </Label>
                          <Input
                            id="firstName"
                            placeholder="First name"
                            value={formData.firstName}
                            onChange={(e) =>
                              handleInputChange("firstName", e.target.value)
                            }
                            className={cn(
                              "h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35",
                              errors.firstName && "border-destructive",
                            )}
                            required
                          />
                          {errors.firstName && (
                            <p className="text-xs font-medium text-red-600">
                              {errors.firstName}
                            </p>
                          )}
                        </div>
                        <div className="space-y-2">
                          <Label
                            className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                            htmlFor="lastName"
                          >
                            Last Name *
                          </Label>
                          <Input
                            id="lastName"
                            placeholder="Last name"
                            value={formData.lastName}
                            onChange={(e) =>
                              handleInputChange("lastName", e.target.value)
                            }
                            className={cn(
                              "h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35",
                              errors.lastName && "border-destructive",
                            )}
                            required
                          />
                          {errors.lastName && (
                            <p className="text-xs font-medium text-red-600">
                              {errors.lastName}
                            </p>
                          )}
                        </div>
                      </div>
                      {/* Gender Field */}
                      <div className="space-y-2">
                        <Label
                          className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                          htmlFor="gender"
                        >
                          Gender *
                        </Label>
                        <Select
                          value={formData.gender}
                          onValueChange={(val) =>
                            handleInputChange("gender", val)
                          }
                        >
                          <SelectTrigger className="w-full rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 shadow-none data-[size=default]:h-12">
                            <SelectValue placeholder="Select Your Gender" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="male">Male</SelectItem>
                            <SelectItem value="female">Female</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Nickname Field (Optional) */}
                      <div className="space-y-2">
                        <Label
                          className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                          htmlFor="nickname"
                        >
                          Nickname (Optional)
                        </Label>
                        <Input
                          id="nickname"
                          placeholder="Choose a nickname"
                          value={formData.nickname}
                          onChange={(e) =>
                            handleInputChange("nickname", e.target.value)
                          }
                          className="h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35"
                        />
                      </div>

                      {/* Date of Birth Field */}
                      <div className="space-y-2">
                        <Label className="text-[12px] font-semibold tracking-wide text-[#45473d]">
                          Date of Birth *
                        </Label>
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              className={cn(
                                "h-12 w-full justify-start rounded-xl border-[#e5e5dc] bg-[#f8f8f3] text-left font-normal shadow-none hover:bg-[#f2f3eb]",
                                !formData.dateOfBirth &&
                                  "text-muted-foreground",
                                errors.dateOfBirth && "border-destructive",
                              )}
                            >
                              <CalendarIcon className="mr-2 h-4 w-4" />
                              {formData.dateOfBirth ? (
                                format(formData.dateOfBirth, "PPP")
                              ) : (
                                <span>Pick a date</span>
                              )}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={formData.dateOfBirth}
                              onSelect={(date) =>
                                handleInputChange("dateOfBirth", date ?? null)
                              }
                              disabled={(date) =>
                                date > new Date() ||
                                date < new Date("1900-01-01")
                              }
                              initialFocus
                              captionLayout="dropdown"
                            />
                          </PopoverContent>
                        </Popover>
                        {errors.dateOfBirth && (
                          <p className="text-xs font-medium text-red-600">
                            {errors.dateOfBirth}
                          </p>
                        )}
                      </div>

                      {/* About Me Field (Optional) */}
                      <div className="space-y-2">
                        <Label
                          className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                          htmlFor="aboutMe"
                        >
                          About Me (Optional)
                        </Label>
                        <Textarea
                          id="aboutMe"
                          placeholder="Tell us about yourself..."
                          value={formData.aboutMe}
                          onChange={(e) =>
                            handleInputChange("aboutMe", e.target.value)
                          }
                          rows={3}
                          className="min-h-24 py-3 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35"
                        />
                      </div>

                      {/* Password Fields */}
                      <div className="space-y-2">
                        <Label
                          className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                          htmlFor="register-password"
                        >
                          Password *
                        </Label>
                        <div className="relative">
                          <Input
                            id="register-password"
                            type={showPassword ? "text" : "password"}
                            placeholder="Create a password"
                            value={formData.password}
                            onChange={(e) =>
                              handleInputChange("password", e.target.value)
                            }
                            className={cn(
                              "h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35",
                              errors.password && "border-destructive",
                              "pr-10",
                            )}
                            required
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-0 top-0 h-full rounded-r-xl px-3 py-2 text-[#85867c] hover:bg-transparent hover:text-[#171813]"
                            onClick={() => setShowPassword(!showPassword)}
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <Eye className="h-4 w-4 text-muted-foreground" />
                            )}
                          </Button>
                        </div>
                        {errors.password && (
                          <p className="text-xs font-medium text-red-600">
                            {errors.password}
                          </p>
                        )}
                      </div>

                      <div className="space-y-2">
                        <Label
                          className="text-[12px] font-semibold tracking-wide text-[#45473d]"
                          htmlFor="confirmPassword"
                        >
                          Confirm Password *
                        </Label>
                        <div className="relative">
                          <Input
                            id="confirmPassword"
                            type={showConfirmPassword ? "text" : "password"}
                            placeholder="Confirm your password"
                            value={formData.confirmPassword}
                            onChange={(e) =>
                              handleInputChange(
                                "confirmPassword",
                                e.target.value,
                              )
                            }
                            className={cn(
                              "h-12 rounded-xl border-[#e5e5dc] bg-[#f8f8f3] px-4 text-sm text-[#171813] shadow-none placeholder:text-[#a1a296] transition focus-visible:border-[#a8cf58] focus-visible:ring-2 focus-visible:ring-[#c8f169]/35",
                              errors.confirmPassword && "border-destructive",
                              "pr-10",
                            )}
                            required
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-0 top-0 h-full rounded-r-xl px-3 py-2 text-[#85867c] hover:bg-transparent hover:text-[#171813]"
                            onClick={() =>
                              setShowConfirmPassword(!showConfirmPassword)
                            }
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <Eye className="h-4 w-4 text-muted-foreground" />
                            )}
                          </Button>
                        </div>
                        {errors.confirmPassword && (
                          <p className="text-xs font-medium text-red-600">
                            {errors.confirmPassword}
                          </p>
                        )}
                      </div>

                      {/* General error message */}
                      {errors.general && (
                        <p className="rounded-xl bg-red-50 px-4 py-3 text-center text-xs font-medium text-red-700">
                          {errors.general}
                        </p>
                      )}

                      {/* Submit Button */}
                      <Button
                        type="submit"
                        className="h-12 w-full cursor-pointer rounded-xl bg-[#171813] text-sm font-semibold text-[#f8f8f3] shadow-[0_8px_18px_-10px_rgba(23,24,19,0.7)] transition hover:bg-[#34372b]"
                        disabled={isLoading}
                      >
                        {isLoading ? "Creating Account..." : "Create Account"}
                      </Button>
                    </form>
                  </TabsContent>
                </Tabs>
              )}
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  );
}
