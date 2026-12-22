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
