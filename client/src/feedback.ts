import Swal from "sweetalert2";
import "sweetalert2/dist/sweetalert2.min.css";

export function showSuccessAlert(title: string) {
  void Swal.fire({
    toast: false,
    position: "center",
    icon: "success",
    title,
    showConfirmButton: false,
    timer: 3000,
    timerProgressBar: true
  });
}

export function showErrorAlert(title: string, text?: string) {
  void Swal.fire({
    icon: "error",
    title,
    text,
    confirmButtonText: "Close",
    confirmButtonColor: "#4f46e5",
    customClass: {
      popup: "nsct-swal",
      confirmButton: "nsct-swal-confirm"
    }
  });
}

export function showWarningAlert(title: string, text?: string, confirmButtonText = "Continue") {
  void Swal.fire({
    icon: "warning",
    title,
    text,
    confirmButtonText,
    confirmButtonColor: "#4f46e5",
    customClass: {
      popup: "nsct-swal",
      confirmButton: "nsct-swal-confirm"
    }
  });
}

export async function confirmAction(title: string, text: string, confirmButtonText = "Confirm") {
  const result = await Swal.fire({
    icon: "warning",
    title,
    text,
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText: "Cancel",
    confirmButtonColor: "#dc2626",
    cancelButtonColor: "#64748b",
    allowOutsideClick: false,
    customClass: {
      popup: "nsct-swal",
      confirmButton: "nsct-swal-confirm",
      cancelButton: "nsct-swal-cancel"
    }
  });
  return result.isConfirmed;
}
